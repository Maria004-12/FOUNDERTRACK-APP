from fastapi import FastAPI, APIRouter, HTTPException, Header, Response, Cookie, UploadFile, File
from fastapi.responses import JSONResponse, FileResponse
from dotenv import load_dotenv
from starlette.middleware.cors import CORSMiddleware
from motor.motor_asyncio import AsyncIOMotorClient
import os
import logging
from pathlib import Path
from pydantic import BaseModel, Field
from typing import List, Optional, Dict
import uuid
from datetime import datetime, timezone, timedelta
import httpx
import pandas as pd
import io
import json
from emergentintegrations.llm.chat import LlmChat, UserMessage

ROOT_DIR = Path(__file__).parent
load_dotenv(ROOT_DIR / '.env')

# Get Emergent LLM key from environment or use default
EMERGENT_LLM_KEY = os.environ.get('EMERGENT_LLM_KEY', 'sk-emergent-b7032B607D0D766319')

# MongoDB connection
mongo_url = os.environ['MONGO_URL']
client = AsyncIOMotorClient(mongo_url)
db = client[os.environ['DB_NAME']]

# Create the main app
app = FastAPI()
api_router = APIRouter(prefix="/api")

# ==================== MODELS ====================

class User(BaseModel):
    user_id: str
    email: str
    name: str
    picture: Optional[str] = None
    created_at: datetime

class SessionDataResponse(BaseModel):
    id: str
    email: str
    name: str
    picture: Optional[str]
    session_token: str

class Income(BaseModel):
    user_id: str
    amount: float
    category: str
    note: Optional[str] = None
    date: str  # YYYY-MM-DD format
    created_at: datetime

class Expense(BaseModel):
    user_id: str
    amount: float
    category: str
    note: Optional[str] = None
    date: str  # YYYY-MM-DD format
    created_at: datetime

class Client(BaseModel):
    user_id: str
    name: str
    contact: Optional[str] = None
    last_interaction: Optional[str] = None  # YYYY-MM-DD format
    next_followup: Optional[str] = None  # YYYY-MM-DD format
    payment_status: str = "pending"  # pending, paid, overdue
    pending_amount: Optional[float] = None
    notes: Optional[str] = None
    created_at: datetime

class Goal(BaseModel):
    user_id: str
    month: str  # YYYY-MM format
    revenue_target: float
    expense_limit: float
    customer_target: int
    created_at: datetime

class Task(BaseModel):
    user_id: str
    title: str
    description: Optional[str] = None
    assigned_to: Optional[str] = None
    deadline: Optional[str] = None  # YYYY-MM-DD format
    status: str = "pending"  # pending, in_progress, completed
    priority: str = "medium"  # low, medium, high
    created_at: datetime

class DashboardResponse(BaseModel):
    today_revenue: float
    today_expenses: float
    pending_payments: float
    leads_count: int
    overdue_tasks: int
    cash_runway_days: int
    status: str  # green, yellow, red

class InsightResponse(BaseModel):
    type: str  # info, warning, success, error
    message: str
    action_suggestion: Optional[str] = None

class Employee(BaseModel):
    user_id: str
    name: str
    role: Optional[str] = None
    department: Optional[str] = None
    joining_date: Optional[str] = None  # YYYY-MM-DD format
    salary: Optional[float] = None
    targets: Optional[str] = None
    performance_status: str = "active"  # active, inactive, on_leave
    tasks_completed: int = 0
    goals_achieved: int = 0
    performance_score: Optional[int] = None  # 1-10 scale
    notes: Optional[str] = None
    created_at: datetime

class Meeting(BaseModel):
    user_id: str
    title: str
    description: Optional[str] = None
    date: str  # YYYY-MM-DD
    time: Optional[str] = None  # HH:MM
    participants: Optional[str] = None
    status: str = "scheduled"  # scheduled, completed, cancelled
    created_at: datetime

class Reminder(BaseModel):
    user_id: str
    title: str
    description: Optional[str] = None
    date: str  # YYYY-MM-DD
    time: Optional[str] = None  # HH:MM
    priority: str = "medium"  # high, medium, low
    recurring: str = "none"  # none, daily, weekly, monthly
    recurring_day: Optional[int] = None  # 0-6 for weekly (Sunday=0), 1-31 for monthly
    status: str = "active"  # active, completed, snoozed, cancelled
    notification_id: Optional[str] = None
    snooze_count: int = 0
    created_at: datetime

# ==================== HEALTH CHECK ====================

# Add health check endpoint
@api_router.get("/")
async def root():
    return {"status": "ok", "message": "FounderTrack API"}

# ==================== AUTH HELPERS ====================

async def get_current_user(authorization: Optional[str] = Header(None), session_token: Optional[str] = Cookie(None)) -> Optional[User]:
    token = None
    
    # Check Authorization header first
    if authorization and authorization.startswith("Bearer "):
        token = authorization.replace("Bearer ", "")
    # Fallback to cookie
    elif session_token:
        token = session_token
    
    if not token:
        return None
    
    # Find session
    session = await db.user_sessions.find_one({"session_token": token}, {"_id": 0})
    if not session:
        return None
    
    # Check expiry (handle timezone-naive datetimes)
    expires_at = session["expires_at"]
    if expires_at.tzinfo is None:
        expires_at = expires_at.replace(tzinfo=timezone.utc)
    
    if expires_at <= datetime.now(timezone.utc):
        return None
    
    # Get user
    user_doc = await db.users.find_one({"user_id": session["user_id"]}, {"_id": 0})
    if user_doc:
        return User(**user_doc)
    return None

# ==================== AUTH ENDPOINTS ====================

@api_router.post("/auth/session")
async def exchange_session(session_id: str = Header(None, alias="X-Session-ID")):
    if not session_id:
        raise HTTPException(status_code=400, detail="Session ID required")
    
    # Call Emergent Auth API
    async with httpx.AsyncClient() as client:
        try:
            response = await client.get(
                "https://demobackend.emergentagent.com/auth/v1/env/oauth/session-data",
                headers={"X-Session-ID": session_id}
            )
            response.raise_for_status()
            user_data = response.json()
        except Exception as e:
            raise HTTPException(status_code=400, detail=f"Failed to exchange session: {str(e)}")
    
    # Create SessionDataResponse from the API response
    session_data = SessionDataResponse(**user_data)
    
    # Check if user exists
    existing_user = await db.users.find_one({"email": session_data.email}, {"_id": 0})
    
    if not existing_user:
        # Create new user
        user_id = f"user_{uuid.uuid4().hex[:12]}"
        await db.users.insert_one({
            "user_id": user_id,
            "email": session_data.email,
            "name": session_data.name,
            "picture": session_data.picture,
            "created_at": datetime.now(timezone.utc)
        })
    else:
        user_id = existing_user["user_id"]
    
    # Store session
    await db.user_sessions.insert_one({
        "user_id": user_id,
        "session_token": session_data.session_token,
        "expires_at": datetime.now(timezone.utc) + timedelta(days=7),
        "created_at": datetime.now(timezone.utc)
    })
    
    # Return response with cookie
    response = JSONResponse(content={
        "user_id": user_id,
        "email": session_data.email,
        "name": session_data.name,
        "picture": session_data.picture,
        "session_token": session_data.session_token
    })
    
    response.set_cookie(
        key="session_token",
        value=session_data.session_token,
        httponly=True,
        secure=True,
        samesite="none",
        max_age=7*24*60*60,
        path="/"
    )
    
    return response

@api_router.get("/auth/me")
async def get_me(authorization: Optional[str] = Header(None), session_token: Optional[str] = Cookie(None)):
    user = await get_current_user(authorization, session_token)
    if not user:
        raise HTTPException(status_code=401, detail="Not authenticated")
    return user

@api_router.post("/auth/logout")
async def logout(authorization: Optional[str] = Header(None), session_token: Optional[str] = Cookie(None)):
    token = None
    if authorization and authorization.startswith("Bearer "):
        token = authorization.replace("Bearer ", "")
    elif session_token:
        token = session_token
    
    if token:
        await db.user_sessions.delete_one({"session_token": token})
    
    response = JSONResponse(content={"message": "Logged out"})
    response.delete_cookie("session_token")
    return response

# ==================== DASHBOARD ====================

@api_router.get("/dashboard", response_model=DashboardResponse)
async def get_dashboard(authorization: Optional[str] = Header(None), session_token: Optional[str] = Cookie(None)):
    user = await get_current_user(authorization, session_token)
    if not user:
        raise HTTPException(status_code=401, detail="Not authenticated")
    
    today = datetime.now(timezone.utc).strftime("%Y-%m-%d")
    
    # Today's revenue
    income_cursor = db.income.find({"user_id": user.user_id, "date": today}, {"_id": 0})
    today_revenue = sum([inc["amount"] async for inc in income_cursor])
    
    # Today's expenses
    expense_cursor = db.expenses.find({"user_id": user.user_id, "date": today}, {"_id": 0})
    today_expenses = sum([exp["amount"] async for exp in expense_cursor])
    
    # Pending payments
    clients_cursor = db.clients.find({"user_id": user.user_id, "payment_status": "pending"}, {"_id": 0})
    pending_payments = sum([client.get("pending_amount", 0) async for client in clients_cursor if client.get("pending_amount")])
    
    # Leads count (clients without last interaction)
    leads_count = await db.clients.count_documents({"user_id": user.user_id, "last_interaction": None})
    
    # Overdue tasks
    overdue_tasks = await db.tasks.count_documents({
        "user_id": user.user_id,
        "status": {"$ne": "completed"},
        "deadline": {"$lt": today}
    })
    
    # Calculate cash runway (simplified: total income - total expenses / average daily expenses)
    all_income_cursor = db.income.find({"user_id": user.user_id}, {"_id": 0})
    total_income = sum([inc["amount"] async for inc in all_income_cursor])
    
    all_expense_cursor = db.expenses.find({"user_id": user.user_id}, {"_id": 0})
    total_expenses = sum([exp["amount"] async for exp in all_expense_cursor])
    
    # Get expense count for average calculation
    expense_count = await db.expenses.count_documents({"user_id": user.user_id})
    avg_daily_expense = total_expenses / max(expense_count, 1)
    
    cash_on_hand = total_income - total_expenses
    cash_runway_days = int(cash_on_hand / max(avg_daily_expense, 1)) if avg_daily_expense > 0 else 999
    
    # Determine status (green/yellow/red)
    status = "green"
    if cash_runway_days < 30 or overdue_tasks > 5:
        status = "red"
    elif cash_runway_days < 60 or overdue_tasks > 2:
        status = "yellow"
    
    return DashboardResponse(
        today_revenue=today_revenue,
        today_expenses=today_expenses,
        pending_payments=pending_payments,
        leads_count=leads_count,
        overdue_tasks=overdue_tasks,
        cash_runway_days=cash_runway_days,
        status=status
    )

# ==================== INCOME ENDPOINTS ====================

@api_router.post("/income")
async def create_income(
    amount: float,
    category: str,
    note: Optional[str] = None,
    date: Optional[str] = None,
    authorization: Optional[str] = Header(None),
    session_token: Optional[str] = Cookie(None)
):
    user = await get_current_user(authorization, session_token)
    if not user:
        raise HTTPException(status_code=401, detail="Not authenticated")
    
    if date is None:
        date = datetime.now(timezone.utc).strftime("%Y-%m-%d")
    
    income = Income(
        user_id=user.user_id,
        amount=amount,
        category=category,
        note=note,
        date=date,
        created_at=datetime.now(timezone.utc)
    )
    
    await db.income.insert_one(income.dict())
    return {"message": "Income added", "income": income.dict()}

@api_router.get("/income")
async def get_income(
    start_date: Optional[str] = None,
    end_date: Optional[str] = None,
    authorization: Optional[str] = Header(None),
    session_token: Optional[str] = Cookie(None)
):
    user = await get_current_user(authorization, session_token)
    if not user:
        raise HTTPException(status_code=401, detail="Not authenticated")
    
    query = {"user_id": user.user_id}
    if start_date and end_date:
        query["date"] = {"$gte": start_date, "$lte": end_date}
    
    income_list = await db.income.find(query, {"_id": 0}).sort("date", -1).to_list(1000)
    return {"income": income_list}

# ==================== EXPENSE ENDPOINTS ====================

@api_router.post("/expenses")
async def create_expense(
    amount: float,
    category: str,
    note: Optional[str] = None,
    date: Optional[str] = None,
    authorization: Optional[str] = Header(None),
    session_token: Optional[str] = Cookie(None)
):
    user = await get_current_user(authorization, session_token)
    if not user:
        raise HTTPException(status_code=401, detail="Not authenticated")
    
    if date is None:
        date = datetime.now(timezone.utc).strftime("%Y-%m-%d")
    
    expense = Expense(
        user_id=user.user_id,
        amount=amount,
        category=category,
        note=note,
        date=date,
        created_at=datetime.now(timezone.utc)
    )
    
    await db.expenses.insert_one(expense.dict())
    return {"message": "Expense added", "expense": expense.dict()}

@api_router.get("/expenses")
async def get_expenses(
    start_date: Optional[str] = None,
    end_date: Optional[str] = None,
    authorization: Optional[str] = Header(None),
    session_token: Optional[str] = Cookie(None)
):
    user = await get_current_user(authorization, session_token)
    if not user:
        raise HTTPException(status_code=401, detail="Not authenticated")
    
    query = {"user_id": user.user_id}
    if start_date and end_date:
        query["date"] = {"$gte": start_date, "$lte": end_date}
    
    expense_list = await db.expenses.find(query, {"_id": 0}).sort("date", -1).to_list(1000)
    return {"expenses": expense_list}

# ==================== CLIENT ENDPOINTS ====================

@api_router.post("/clients")
async def create_client(
    name: str,
    contact: Optional[str] = None,
    payment_status: str = "pending",
    pending_amount: Optional[float] = None,
    notes: Optional[str] = None,
    authorization: Optional[str] = Header(None),
    session_token: Optional[str] = Cookie(None)
):
    user = await get_current_user(authorization, session_token)
    if not user:
        raise HTTPException(status_code=401, detail="Not authenticated")
    
    client = Client(
        user_id=user.user_id,
        name=name,
        contact=contact,
        payment_status=payment_status,
        pending_amount=pending_amount,
        notes=notes,
        created_at=datetime.now(timezone.utc)
    )
    
    result = await db.clients.insert_one(client.dict())
    return {"message": "Client added", "client": client.dict()}

@api_router.get("/clients")
async def get_clients(
    authorization: Optional[str] = Header(None),
    session_token: Optional[str] = Cookie(None)
):
    user = await get_current_user(authorization, session_token)
    if not user:
        raise HTTPException(status_code=401, detail="Not authenticated")
    
    clients = await db.clients.find({"user_id": user.user_id}, {"_id": 0}).to_list(1000)
    return {"clients": clients}

@api_router.put("/clients/{client_id}")
async def update_client(
    client_id: str,
    name: Optional[str] = None,
    contact: Optional[str] = None,
    last_interaction: Optional[str] = None,
    next_followup: Optional[str] = None,
    payment_status: Optional[str] = None,
    pending_amount: Optional[float] = None,
    notes: Optional[str] = None,
    authorization: Optional[str] = Header(None),
    session_token: Optional[str] = Cookie(None)
):
    user = await get_current_user(authorization, session_token)
    if not user:
        raise HTTPException(status_code=401, detail="Not authenticated")
    
    update_data = {}
    if name is not None:
        update_data["name"] = name
    if contact is not None:
        update_data["contact"] = contact
    if last_interaction is not None:
        update_data["last_interaction"] = last_interaction
    if next_followup is not None:
        update_data["next_followup"] = next_followup
    if payment_status is not None:
        update_data["payment_status"] = payment_status
    if pending_amount is not None:
        update_data["pending_amount"] = pending_amount
    if notes is not None:
        update_data["notes"] = notes
    
    await db.clients.update_one(
        {"user_id": user.user_id, "created_at": {"$exists": True}},
        {"$set": update_data}
    )
    
    return {"message": "Client updated"}

# ==================== GOAL ENDPOINTS ====================

@api_router.post("/goals")
async def create_goal(
    month: str,
    revenue_target: float,
    expense_limit: float,
    customer_target: int,
    authorization: Optional[str] = Header(None),
    session_token: Optional[str] = Cookie(None)
):
    user = await get_current_user(authorization, session_token)
    if not user:
        raise HTTPException(status_code=401, detail="Not authenticated")
    
    # Check if goal exists for this month
    existing = await db.goals.find_one({"user_id": user.user_id, "month": month}, {"_id": 0})
    if existing:
        # Update existing goal
        await db.goals.update_one(
            {"user_id": user.user_id, "month": month},
            {"$set": {
                "revenue_target": revenue_target,
                "expense_limit": expense_limit,
                "customer_target": customer_target
            }}
        )
        return {"message": "Goal updated"}
    
    goal = Goal(
        user_id=user.user_id,
        month=month,
        revenue_target=revenue_target,
        expense_limit=expense_limit,
        customer_target=customer_target,
        created_at=datetime.now(timezone.utc)
    )
    
    await db.goals.insert_one(goal.dict())
    return {"message": "Goal created", "goal": goal.dict()}

@api_router.get("/goals/{month}")
async def get_goal(
    month: str,
    authorization: Optional[str] = Header(None),
    session_token: Optional[str] = Cookie(None)
):
    user = await get_current_user(authorization, session_token)
    if not user:
        raise HTTPException(status_code=401, detail="Not authenticated")
    
    goal = await db.goals.find_one({"user_id": user.user_id, "month": month}, {"_id": 0})
    if not goal:
        return {"goal": None}
    
    # Calculate actuals
    start_date = f"{month}-01"
    # Get last day of month
    year, month_num = month.split("-")
    if int(month_num) == 12:
        end_date = f"{int(year)+1}-01-01"
    else:
        end_date = f"{year}-{int(month_num)+1:02d}-01"
    
    # Revenue actual
    income_cursor = db.income.find({
        "user_id": user.user_id,
        "date": {"$gte": start_date, "$lt": end_date}
    }, {"_id": 0})
    revenue_actual = sum([inc["amount"] async for inc in income_cursor])
    
    # Expense actual
    expense_cursor = db.expenses.find({
        "user_id": user.user_id,
        "date": {"$gte": start_date, "$lt": end_date}
    }, {"_id": 0})
    expense_actual = sum([exp["amount"] async for exp in expense_cursor])
    
    # Customer actual (clients with interaction in this month)
    customer_actual = await db.clients.count_documents({
        "user_id": user.user_id,
        "created_at": {"$gte": datetime.fromisoformat(start_date).replace(tzinfo=timezone.utc)}
    })
    
    return {
        "goal": goal,
        "actuals": {
            "revenue": revenue_actual,
            "expenses": expense_actual,
            "customers": customer_actual
        }
    }

# ==================== TASK ENDPOINTS ====================

@api_router.post("/tasks")
async def create_task(
    title: str,
    description: Optional[str] = None,
    assigned_to: Optional[str] = None,
    deadline: Optional[str] = None,
    priority: str = "medium",
    authorization: Optional[str] = Header(None),
    session_token: Optional[str] = Cookie(None)
):
    user = await get_current_user(authorization, session_token)
    if not user:
        raise HTTPException(status_code=401, detail="Not authenticated")
    
    task = Task(
        user_id=user.user_id,
        title=title,
        description=description,
        assigned_to=assigned_to,
        deadline=deadline,
        priority=priority,
        created_at=datetime.now(timezone.utc)
    )
    
    await db.tasks.insert_one(task.dict())
    return {"message": "Task created", "task": task.dict()}

@api_router.get("/tasks")
async def get_tasks(
    status: Optional[str] = None,
    authorization: Optional[str] = Header(None),
    session_token: Optional[str] = Cookie(None)
):
    user = await get_current_user(authorization, session_token)
    if not user:
        raise HTTPException(status_code=401, detail="Not authenticated")
    
    query = {"user_id": user.user_id}
    if status:
        query["status"] = status
    
    tasks = await db.tasks.find(query, {"_id": 0}).sort("deadline", 1).to_list(1000)
    return {"tasks": tasks}

@api_router.put("/tasks/{task_id}")
async def update_task(
    task_id: str,
    status: Optional[str] = None,
    title: Optional[str] = None,
    description: Optional[str] = None,
    authorization: Optional[str] = Header(None),
    session_token: Optional[str] = Cookie(None)
):
    user = await get_current_user(authorization, session_token)
    if not user:
        raise HTTPException(status_code=401, detail="Not authenticated")
    
    update_data = {}
    if status:
        update_data["status"] = status
    if title:
        update_data["title"] = title
    if description:
        update_data["description"] = description
    
    await db.tasks.update_one(
        {"user_id": user.user_id, "created_at": {"$exists": True}},
        {"$set": update_data}
    )
    
    return {"message": "Task updated"}

@api_router.put("/tasks/complete")
async def complete_task_by_title(
    title: str,
    authorization: Optional[str] = Header(None),
    session_token: Optional[str] = Cookie(None)
):
    """Complete a task by matching title (for voice commands)"""
    user = await get_current_user(authorization, session_token)
    if not user:
        raise HTTPException(status_code=401, detail="Not authenticated")
    
    # Find task by partial title match (case-insensitive)
    task = await db.tasks.find_one({
        "user_id": user.user_id,
        "title": {"$regex": title, "$options": "i"},
        "status": {"$ne": "completed"}
    })
    
    if not task:
        raise HTTPException(status_code=404, detail=f"No pending task found matching '{title}'")
    
    await db.tasks.update_one(
        {"_id": task["_id"]},
        {"$set": {"status": "completed"}}
    )
    
    return {"message": "Task completed", "task_title": task["title"]}

@api_router.delete("/tasks")
async def delete_task_by_title(
    title: str,
    authorization: Optional[str] = Header(None),
    session_token: Optional[str] = Cookie(None)
):
    """Delete a task by matching title (for voice commands)"""
    user = await get_current_user(authorization, session_token)
    if not user:
        raise HTTPException(status_code=401, detail="Not authenticated")
    
    # Find task by partial title match (case-insensitive)
    task = await db.tasks.find_one({
        "user_id": user.user_id,
        "title": {"$regex": title, "$options": "i"}
    })
    
    if not task:
        raise HTTPException(status_code=404, detail=f"No task found matching '{title}'")
    
    await db.tasks.delete_one({"_id": task["_id"]})
    
    return {"message": "Task deleted", "task_title": task["title"]}

@api_router.delete("/tasks/{task_title}")
async def delete_task_by_exact_title(
    task_title: str,
    authorization: Optional[str] = Header(None),
    session_token: Optional[str] = Cookie(None)
):
    """Delete a task by exact title (URL encoded)"""
    user = await get_current_user(authorization, session_token)
    if not user:
        raise HTTPException(status_code=401, detail="Not authenticated")
    
    result = await db.tasks.delete_one({
        "user_id": user.user_id,
        "title": task_title
    })
    
    if result.deleted_count == 0:
        raise HTTPException(status_code=404, detail=f"Task '{task_title}' not found")
    
    return {"message": "Task deleted"}

@api_router.put("/tasks/{task_title}/status")
async def update_task_status_by_title(
    task_title: str,
    status: str,
    authorization: Optional[str] = Header(None),
    session_token: Optional[str] = Cookie(None)
):
    """Update task status by exact title (URL encoded)"""
    user = await get_current_user(authorization, session_token)
    if not user:
        raise HTTPException(status_code=401, detail="Not authenticated")
    
    result = await db.tasks.update_one(
        {"user_id": user.user_id, "title": task_title},
        {"$set": {"status": status}}
    )
    
    if result.matched_count == 0:
        raise HTTPException(status_code=404, detail=f"Task '{task_title}' not found")
    
    return {"message": f"Task status updated to {status}"}

# ==================== ANALYTICS & TRENDS ====================

@api_router.get("/analytics/trends")
async def get_analytics_trends(
    period: str = "week",  # week, month, 3months
    authorization: Optional[str] = Header(None),
    session_token: Optional[str] = Cookie(None)
):
    user = await get_current_user(authorization, session_token)
    if not user:
        raise HTTPException(status_code=401, detail="Not authenticated")
    
    today = datetime.now(timezone.utc)
    
    # Determine date range based on period
    if period == "week":
        days_back = 7
    elif period == "month":
        days_back = 30
    elif period == "3months":
        days_back = 90
    else:
        days_back = 7
    
    start_date = (today - timedelta(days=days_back)).strftime("%Y-%m-%d")
    today_str = today.strftime("%Y-%m-%d")
    
    # Get all income for the period
    income_cursor = db.income.find({
        "user_id": user.user_id,
        "date": {"$gte": start_date, "$lte": today_str}
    }, {"_id": 0})
    income_list = await income_cursor.to_list(10000)
    
    # Get all expenses for the period
    expense_cursor = db.expenses.find({
        "user_id": user.user_id,
        "date": {"$gte": start_date, "$lte": today_str}
    }, {"_id": 0})
    expense_list = await expense_cursor.to_list(10000)
    
    # Group by date
    revenue_by_date = {}
    expense_by_date = {}
    
    for inc in income_list:
        date = inc["date"]
        revenue_by_date[date] = revenue_by_date.get(date, 0) + inc["amount"]
    
    for exp in expense_list:
        date = exp["date"]
        expense_by_date[date] = expense_by_date.get(date, 0) + exp["amount"]
    
    # Generate all dates in range
    date_range = []
    current = datetime.fromisoformat(start_date)
    end = datetime.fromisoformat(today_str)
    
    while current <= end:
        date_range.append(current.strftime("%Y-%m-%d"))
        current += timedelta(days=1)
    
    # Build trend data
    trends = []
    for date in date_range:
        revenue = revenue_by_date.get(date, 0)
        expenses = expense_by_date.get(date, 0)
        profit = revenue - expenses
        
        trends.append({
            "date": date,
            "revenue": revenue,
            "expenses": expenses,
            "profit": profit
        })
    
    # Calculate summary stats
    total_revenue = sum([t["revenue"] for t in trends])
    total_expenses = sum([t["expenses"] for t in trends])
    total_profit = total_revenue - total_expenses
    avg_daily_revenue = total_revenue / max(len(trends), 1)
    avg_daily_expenses = total_expenses / max(len(trends), 1)
    
    return {
        "period": period,
        "start_date": start_date,
        "end_date": today_str,
        "trends": trends,
        "summary": {
            "total_revenue": total_revenue,
            "total_expenses": total_expenses,
            "total_profit": total_profit,
            "avg_daily_revenue": avg_daily_revenue,
            "avg_daily_expenses": avg_daily_expenses
        }
    }

# ==================== EMPLOYEE MANAGEMENT ====================

@api_router.post("/employees/upload-excel")
async def upload_employee_excel(
    file: UploadFile = File(...),
    authorization: Optional[str] = Header(None),
    session_token: Optional[str] = Cookie(None)
):
    user = await get_current_user(authorization, session_token)
    if not user:
        raise HTTPException(status_code=401, detail="Not authenticated")
    
    try:
        # Read Excel file
        contents = await file.read()
        df = pd.read_excel(io.BytesIO(contents))
        
        # Validate required columns
        required_columns = ['name']
        if not all(col in df.columns for col in required_columns):
            raise HTTPException(status_code=400, detail="Excel file must contain 'name' column")
        
        # Process each row
        employees_added = 0
        for _, row in df.iterrows():
            employee = Employee(
                user_id=user.user_id,
                name=str(row.get('name', '')),
                role=str(row.get('role', '')) if pd.notna(row.get('role')) else None,
                department=str(row.get('department', '')) if pd.notna(row.get('department')) else None,
                joining_date=str(row.get('joining_date', '')) if pd.notna(row.get('joining_date')) else None,
                salary=float(row.get('salary', 0)) if pd.notna(row.get('salary')) else None,
                targets=str(row.get('targets', '')) if pd.notna(row.get('targets')) else None,
                performance_status=str(row.get('performance_status', 'active')) if pd.notna(row.get('performance_status')) else 'active',
                tasks_completed=int(row.get('tasks_completed', 0)) if pd.notna(row.get('tasks_completed')) else 0,
                goals_achieved=int(row.get('goals_achieved', 0)) if pd.notna(row.get('goals_achieved')) else 0,
                performance_score=int(row.get('performance_score')) if pd.notna(row.get('performance_score')) else None,
                notes=str(row.get('notes', '')) if pd.notna(row.get('notes')) else None,
                created_at=datetime.now(timezone.utc)
            )
            
            await db.employees.insert_one(employee.dict())
            employees_added += 1
        
        return {"message": f"Successfully added {employees_added} employees", "count": employees_added}
    
    except Exception as e:
        raise HTTPException(status_code=400, detail=f"Failed to process Excel file: {str(e)}")

@api_router.post("/employees")
async def create_employee(
    name: str,
    role: Optional[str] = None,
    department: Optional[str] = None,
    joining_date: Optional[str] = None,
    salary: Optional[float] = None,
    targets: Optional[str] = None,
    performance_status: str = "active",
    authorization: Optional[str] = Header(None),
    session_token: Optional[str] = Cookie(None)
):
    user = await get_current_user(authorization, session_token)
    if not user:
        raise HTTPException(status_code=401, detail="Not authenticated")
    
    employee = Employee(
        user_id=user.user_id,
        name=name,
        role=role,
        department=department,
        joining_date=joining_date,
        salary=salary,
        targets=targets,
        performance_status=performance_status,
        created_at=datetime.now(timezone.utc)
    )
    
    await db.employees.insert_one(employee.dict())
    return {"message": "Employee added", "employee": employee.dict()}

@api_router.get("/employees")
async def get_employees(
    authorization: Optional[str] = Header(None),
    session_token: Optional[str] = Cookie(None)
):
    user = await get_current_user(authorization, session_token)
    if not user:
        raise HTTPException(status_code=401, detail="Not authenticated")
    
    employees = await db.employees.find({"user_id": user.user_id}, {"_id": 0}).to_list(1000)
    return {"employees": employees}

@api_router.put("/employees/{employee_name}")
async def update_employee(
    employee_name: str,
    tasks_completed: Optional[int] = None,
    goals_achieved: Optional[int] = None,
    performance_score: Optional[int] = None,
    performance_status: Optional[str] = None,
    notes: Optional[str] = None,
    authorization: Optional[str] = Header(None),
    session_token: Optional[str] = Cookie(None)
):
    user = await get_current_user(authorization, session_token)
    if not user:
        raise HTTPException(status_code=401, detail="Not authenticated")
    
    update_data = {}
    if tasks_completed is not None:
        update_data["tasks_completed"] = tasks_completed
    if goals_achieved is not None:
        update_data["goals_achieved"] = goals_achieved
    if performance_score is not None:
        update_data["performance_score"] = performance_score
    if performance_status is not None:
        update_data["performance_status"] = performance_status
    if notes is not None:
        update_data["notes"] = notes
    
    await db.employees.update_one(
        {"user_id": user.user_id, "name": employee_name},
        {"$set": update_data}
    )
    
    return {"message": "Employee updated"}

@api_router.delete("/employees/{employee_name}")
async def delete_employee(
    employee_name: str,
    authorization: Optional[str] = Header(None),
    session_token: Optional[str] = Cookie(None)
):
    user = await get_current_user(authorization, session_token)
    if not user:
        raise HTTPException(status_code=401, detail="Not authenticated")
    
    result = await db.employees.delete_one({"user_id": user.user_id, "name": employee_name})
    
    if result.deleted_count == 0:
        raise HTTPException(status_code=404, detail="Employee not found")
    
    return {"message": "Employee deleted"}

@api_router.get("/employees/performance-overview")
async def get_employee_performance_overview(
    authorization: Optional[str] = Header(None),
    session_token: Optional[str] = Cookie(None)
):
    user = await get_current_user(authorization, session_token)
    if not user:
        raise HTTPException(status_code=401, detail="Not authenticated")
    
    employees = await db.employees.find({"user_id": user.user_id}, {"_id": 0}).to_list(1000)
    
    total_employees = len(employees)
    active_employees = len([e for e in employees if e.get("performance_status") == "active"])
    total_tasks_completed = sum([e.get("tasks_completed", 0) for e in employees])
    total_goals_achieved = sum([e.get("goals_achieved", 0) for e in employees])
    avg_performance_score = sum([e.get("performance_score", 0) for e in employees if e.get("performance_score")]) / max(len([e for e in employees if e.get("performance_score")]), 1)
    
    # Top performers (top 3 by performance score)
    top_performers = sorted(
        [e for e in employees if e.get("performance_score")],
        key=lambda x: x.get("performance_score", 0),
        reverse=True
    )[:3]
    
    return {
        "total_employees": total_employees,
        "active_employees": active_employees,
        "total_tasks_completed": total_tasks_completed,
        "total_goals_achieved": total_goals_achieved,
        "avg_performance_score": round(avg_performance_score, 1),
        "top_performers": [{"name": e["name"], "score": e.get("performance_score")} for e in top_performers]
    }

# ==================== VOICE INPUT PARSING ====================

class VoiceInputRequest(BaseModel):
    text: str

class VoiceInputResponse(BaseModel):
    type: str  # income, expense, payment, client
    amount: Optional[float] = None
    category: Optional[str] = None
    description: Optional[str] = None
    client_name: Optional[str] = None
    date: Optional[str] = None
    confidence: float

@api_router.post("/voice/parse")
async def parse_voice_input(
    request: VoiceInputRequest,
    authorization: Optional[str] = Header(None),
    session_token: Optional[str] = Cookie(None)
):
    user = await get_current_user(authorization, session_token)
    if not user:
        raise HTTPException(status_code=401, detail="Not authenticated")
    
    try:
        # Use emergentintegrations library for LLM calls
        today = datetime.now(timezone.utc).strftime("%Y-%m-%d")
        tomorrow = (datetime.now(timezone.utc) + timedelta(days=1)).strftime("%Y-%m-%d")
        
        system_prompt = f"""You are FounderTrack Voice Assistant - A Siri-like AI assistant for founders. Parse natural voice commands and extract structured data with intent detection.

Today's date is: {today}
Tomorrow is: {tomorrow}

Supported intents:
- add_income / log_revenue: Record income/revenue
- add_expense / paid / spent: Record expenses
- add_client / new_client: Add new client
- schedule_meeting / meeting / schedule: Schedule a meeting
- set_reminder / remind: Set a reminder
- send_email / email: Send an email
- add_task / task / create task: Create a task
- complete_task / done / finished / mark complete: Mark a task as completed
- delete_task / remove task / cancel task: Delete a task

Extract from natural speech:
- intent (string - the action to perform)
- amount (number - for financial transactions)
- category (string - for income/expense)
- description (string - context and details, or task name for complete/delete)
- task_name (string - name of task to complete or delete)
- client_name (string - person/company name)
- recipient_email (string - email address)
- email_subject (string - email subject line)
- time (string - HH:MM format, e.g., "21:00" for 9 PM)
- date (YYYY-MM-DD - default to today, understand "tomorrow", "next week")
- priority (string - high/medium/low)
- recurring (boolean - for reminders)

Return ONLY valid JSON:
{{
  "intent": "add_income" | "add_expense" | "schedule_meeting" | "set_reminder" | "send_email" | "add_task" | "add_client" | "complete_task" | "delete_task",
  "type": "income" | "expense" | "meeting" | "reminder" | "email" | "task" | "client",
  "amount": number or null,
  "category": "category" or null,
  "description": "description" or null,
  "task_name": "task name to complete or delete" or null,
  "client_name": "name" or null,
  "recipient_email": "email" or null,
  "email_subject": "subject" or null,
  "time": "HH:MM" or null,
  "date": "YYYY-MM-DD" or null,
  "priority": "high" | "medium" | "low" or null,
  "recurring": boolean or null,
  "confidence": 0.0 to 1.0
}}

Examples:
"Schedule a meeting at 9 PM today"
→ {{"intent": "schedule_meeting", "type": "meeting", "description": "Meeting", "time": "21:00", "date": "{today}", "confidence": 0.9}}

"Remind me to follow up with John tomorrow"
→ {{"intent": "set_reminder", "type": "reminder", "description": "Follow up with John", "date": "{tomorrow}", "priority": "medium", "confidence": 0.95}}

"Add expense 5000 for marketing"
→ {{"intent": "add_expense", "type": "expense", "amount": 5000, "category": "Marketing", "description": "marketing expense", "date": "{today}", "confidence": 0.95}}

"Received 20000 from Client A"
→ {{"intent": "add_income", "type": "income", "amount": 20000, "client_name": "Client A", "description": "Payment from Client A", "date": "{today}", "confidence": 0.95}}

"Mark review reports task as done"
→ {{"intent": "complete_task", "type": "task", "task_name": "review reports", "description": "review reports", "confidence": 0.9}}

"Complete the follow up task"
→ {{"intent": "complete_task", "type": "task", "task_name": "follow up", "description": "follow up", "confidence": 0.9}}

"Delete the meeting prep task"
→ {{"intent": "delete_task", "type": "task", "task_name": "meeting prep", "description": "meeting prep", "confidence": 0.9}}

"Remove task read books"
→ {{"intent": "delete_task", "type": "task", "task_name": "read books", "description": "read books", "confidence": 0.9}}"""
        
        # Initialize LlmChat with Emergent key
        chat = LlmChat(
            api_key=EMERGENT_LLM_KEY,
            session_id=f"voice_{user.user_id}_{datetime.now().timestamp()}",
            system_message=system_prompt
        ).with_model("openai", "gpt-4o-mini")
        
        # Create message and get response
        user_message = UserMessage(text=request.text)
        response_text = await chat.send_message(user_message)
        
        # Parse JSON response - handle potential markdown wrapping
        if "```json" in response_text:
            response_text = response_text.split("```json")[1].split("```")[0].strip()
        elif "```" in response_text:
            response_text = response_text.split("```")[1].split("```")[0].strip()
        
        parsed_data = json.loads(response_text)
        
        return parsed_data
    
    except json.JSONDecodeError as e:
        logging.error(f"JSON parse error: {e}")
        raise HTTPException(status_code=500, detail="Failed to parse AI response")
    except Exception as e:
        logging.error(f"Voice parse error: {e}")
        raise HTTPException(status_code=500, detail=f"Error: {str(e)}")

# ==================== MEETINGS ENDPOINTS ====================

class MeetingCreate(BaseModel):
    title: str
    description: Optional[str] = None
    date: str
    time: Optional[str] = None
    participants: Optional[str] = None

@api_router.post("/meetings")
async def create_meeting(
    meeting_data: MeetingCreate,
    authorization: Optional[str] = Header(None),
    session_token: Optional[str] = Cookie(None)
):
    user = await get_current_user(authorization, session_token)
    if not user:
        raise HTTPException(status_code=401, detail="Not authenticated")
    
    meeting = Meeting(
        user_id=user.user_id,
        title=meeting_data.title,
        description=meeting_data.description,
        date=meeting_data.date,
        time=meeting_data.time,
        participants=meeting_data.participants,
        status="scheduled",
        created_at=datetime.now(timezone.utc)
    )
    
    await db.meetings.insert_one(meeting.dict())
    return {"message": "Meeting scheduled", "meeting": meeting.dict()}

@api_router.get("/meetings")
async def get_meetings(
    authorization: Optional[str] = Header(None),
    session_token: Optional[str] = Cookie(None)
):
    user = await get_current_user(authorization, session_token)
    if not user:
        raise HTTPException(status_code=401, detail="Not authenticated")
    
    meetings = await db.meetings.find({"user_id": user.user_id}, {"_id": 0}).sort("date", 1).to_list(1000)
    return {"meetings": meetings}

@api_router.put("/meetings/{meeting_id}")
async def update_meeting(
    meeting_id: str,
    status: Optional[str] = None,
    title: Optional[str] = None,
    authorization: Optional[str] = Header(None),
    session_token: Optional[str] = Cookie(None)
):
    user = await get_current_user(authorization, session_token)
    if not user:
        raise HTTPException(status_code=401, detail="Not authenticated")
    
    update_data = {}
    if status:
        update_data["status"] = status
    if title:
        update_data["title"] = title
    
    await db.meetings.update_one(
        {"user_id": user.user_id, "title": meeting_id},
        {"$set": update_data}
    )
    
    return {"message": "Meeting updated"}

# ==================== REMINDERS ENDPOINTS ====================

class ReminderCreate(BaseModel):
    title: str
    description: Optional[str] = None
    date: str
    time: Optional[str] = None
    priority: str = "medium"
    recurring: str = "none"  # none, daily, weekly, monthly
    recurring_day: Optional[int] = None

@api_router.post("/reminders")
async def create_reminder(
    reminder_data: ReminderCreate,
    authorization: Optional[str] = Header(None),
    session_token: Optional[str] = Cookie(None)
):
    user = await get_current_user(authorization, session_token)
    if not user:
        raise HTTPException(status_code=401, detail="Not authenticated")
    
    reminder_id = str(uuid.uuid4())
    
    reminder = Reminder(
        user_id=user.user_id,
        title=reminder_data.title,
        description=reminder_data.description,
        date=reminder_data.date,
        time=reminder_data.time,
        priority=reminder_data.priority,
        recurring=reminder_data.recurring,
        recurring_day=reminder_data.recurring_day,
        status="active",
        created_at=datetime.now(timezone.utc)
    )
    
    reminder_dict = reminder.dict()
    reminder_dict["id"] = reminder_id
    
    await db.reminders.insert_one(reminder_dict)
    return {"message": "Reminder set", "reminder": reminder_dict}

@api_router.get("/reminders")
async def get_reminders(
    authorization: Optional[str] = Header(None),
    session_token: Optional[str] = Cookie(None)
):
    user = await get_current_user(authorization, session_token)
    if not user:
        raise HTTPException(status_code=401, detail="Not authenticated")
    
    reminders = await db.reminders.find({"user_id": user.user_id, "status": "active"}, {"_id": 0}).sort("date", 1).to_list(1000)
    return {"reminders": reminders}

@api_router.put("/reminders/{reminder_id}")
async def update_reminder(
    reminder_id: str,
    status: Optional[str] = None,
    authorization: Optional[str] = Header(None),
    session_token: Optional[str] = Cookie(None)
):
    user = await get_current_user(authorization, session_token)
    if not user:
        raise HTTPException(status_code=401, detail="Not authenticated")
    
    update_data = {}
    if status:
        update_data["status"] = status
    
    await db.reminders.update_one(
        {"user_id": user.user_id, "title": reminder_id},
        {"$set": update_data}
    )
    
    return {"message": "Reminder updated"}

# ==================== WEEKLY PERFORMANCE ====================

@api_router.get("/weekly-performance")
async def get_weekly_performance(
    authorization: Optional[str] = Header(None),
    session_token: Optional[str] = Cookie(None)
):
    user = await get_current_user(authorization, session_token)
    if not user:
        raise HTTPException(status_code=401, detail="Not authenticated")
    
    today = datetime.now(timezone.utc)
    week_ago = (today - timedelta(days=7)).strftime("%Y-%m-%d")
    today_str = today.strftime("%Y-%m-%d")
    two_weeks_ago = (today - timedelta(days=14)).strftime("%Y-%m-%d")
    
    # This week's revenue
    this_week_income_cursor = db.income.find({
        "user_id": user.user_id,
        "date": {"$gte": week_ago, "$lte": today_str}
    }, {"_id": 0})
    this_week_revenue = sum([inc["amount"] async for inc in this_week_income_cursor])
    
    # Last week's revenue
    last_week_income_cursor = db.income.find({
        "user_id": user.user_id,
        "date": {"$gte": two_weeks_ago, "$lt": week_ago}
    }, {"_id": 0})
    last_week_revenue = sum([inc["amount"] async for inc in last_week_income_cursor])
    
    # This week's expenses
    this_week_expenses_cursor = db.expenses.find({
        "user_id": user.user_id,
        "date": {"$gte": week_ago, "$lte": today_str}
    }, {"_id": 0})
    this_week_expenses = sum([exp["amount"] async for exp in this_week_expenses_cursor])
    
    # Last week's expenses
    last_week_expenses_cursor = db.expenses.find({
        "user_id": user.user_id,
        "date": {"$gte": two_weeks_ago, "$lt": week_ago}
    }, {"_id": 0})
    last_week_expenses = sum([exp["amount"] async for exp in last_week_expenses_cursor])
    
    # Calculate changes
    revenue_change = 0
    expense_change = 0
    
    if last_week_revenue > 0:
        revenue_change = ((this_week_revenue - last_week_revenue) / last_week_revenue) * 100
    elif this_week_revenue > 0:
        revenue_change = 100  # New revenue this week
    
    if last_week_expenses > 0:
        expense_change = ((this_week_expenses - last_week_expenses) / last_week_expenses) * 100
    elif this_week_expenses > 0:
        expense_change = 100
    
    # Net profit this week vs last week
    this_week_profit = this_week_revenue - this_week_expenses
    last_week_profit = last_week_revenue - last_week_expenses
    
    profit_change = 0
    if last_week_profit != 0:
        profit_change = ((this_week_profit - last_week_profit) / abs(last_week_profit)) * 100
    
    # New clients this week
    this_week_clients = await db.clients.count_documents({
        "user_id": user.user_id,
        "created_at": {"$gte": datetime.fromisoformat(week_ago).replace(tzinfo=timezone.utc)}
    })
    
    return {
        "this_week": {
            "revenue": this_week_revenue,
            "expenses": this_week_expenses,
            "profit": this_week_profit,
            "new_clients": this_week_clients
        },
        "last_week": {
            "revenue": last_week_revenue,
            "expenses": last_week_expenses,
            "profit": last_week_profit
        },
        "changes": {
            "revenue_change": revenue_change,
            "expense_change": expense_change,
            "profit_change": profit_change
        }
    }

# ==================== INSIGHTS ====================

@api_router.get("/insights")
async def get_insights(
    authorization: Optional[str] = Header(None),
    session_token: Optional[str] = Cookie(None)
):
    user = await get_current_user(authorization, session_token)
    if not user:
        raise HTTPException(status_code=401, detail="Not authenticated")
    
    insights = []
    
    # Get weekly performance data
    performance = await get_weekly_performance(authorization, session_token)
    
    # Revenue insights
    if performance["changes"]["revenue_change"] != 0:
        change = performance["changes"]["revenue_change"]
        if abs(change) >= 5:  # Only show if significant change
            insights.append(InsightResponse(
                type="success" if change > 0 else "warning",
                message=f"Revenue {'increased' if change > 0 else 'decreased'} by {abs(change):.1f}% this week",
                action_suggestion=None if change > 0 else "Review your sales pipeline and client engagement"
            ))
    
    # Expense insights
    if performance["changes"]["expense_change"] != 0:
        change = performance["changes"]["expense_change"]
        if abs(change) >= 10:
            insights.append(InsightResponse(
                type="warning" if change > 0 else "success",
                message=f"Expenses {'increased' if change > 0 else 'decreased'} by {abs(change):.1f}% this week",
                action_suggestion="Review your spending categories" if change > 0 else "Great job controlling costs!"
            ))
    
    # Profit insight
    if performance["this_week"]["profit"] < 0:
        insights.append(InsightResponse(
            type="error",
            message=f"Your business lost ${abs(performance['this_week']['profit']):.2f} this week",
            action_suggestion="Focus on increasing revenue or cutting unnecessary expenses"
        ))
    elif performance["changes"]["profit_change"] > 20:
        insights.append(InsightResponse(
            type="success",
            message=f"Profit improved by {performance['changes']['profit_change']:.1f}% this week!",
            action_suggestion="Keep up the great work!"
        ))
    
    # New clients insight
    if performance["this_week"]["new_clients"] > 0:
        insights.append(InsightResponse(
            type="success",
            message=f"You acquired {performance['this_week']['new_clients']} new client(s) this week",
            action_suggestion="Make sure to follow up with new clients for a great first impression"
        ))
    
    # Get this week's data
    today = datetime.now(timezone.utc)
    today_str = today.strftime("%Y-%m-%d")
    
    # Check for clients needing follow-up
    clients_to_followup = await db.clients.count_documents({
        "user_id": user.user_id,
        "next_followup": {"$lte": today_str},
        "payment_status": "pending"
    })
    
    if clients_to_followup > 0:
        insights.append(InsightResponse(
            type="info",
            message=f"You have {clients_to_followup} client(s) to follow up with",
            action_suggestion="Check your client list and reach out to pending clients"
        ))
    
    # Check overdue tasks
    overdue_count = await db.tasks.count_documents({
        "user_id": user.user_id,
        "deadline": {"$lt": today_str},
        "status": {"$ne": "completed"}
    })
    
    if overdue_count > 0:
        insights.append(InsightResponse(
            type="error",
            message=f"{overdue_count} task(s) are overdue",
            action_suggestion="Prioritize completing overdue tasks or reschedule them"
        ))
    
    # Cash runway warning
    dashboard = await get_dashboard(authorization, session_token)
    if dashboard.cash_runway_days < 30:
        insights.append(InsightResponse(
            type="error",
            message=f"Low cash runway: {dashboard.cash_runway_days} days remaining",
            action_suggestion="Focus on collecting pending payments and reducing expenses"
        ))
    
    return {"insights": [ins.dict() for ins in insights]}

# Include router
app.include_router(api_router)

app.add_middleware(
    CORSMiddleware,
    allow_credentials=True,
    allow_origins=["*"],
    allow_methods=["*"],
    allow_headers=["*"],
)

logging.basicConfig(
    level=logging.INFO,
    format='%(asctime)s - %(name)s - %(levelname)s - %(message)s'
)
logger = logging.getLogger(__name__)

@app.on_event("shutdown")
async def shutdown_db_client():
    client.close()
