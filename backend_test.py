#!/usr/bin/env python3
"""
BizPulse Backend API Testing Suite
Tests all backend endpoints comprehensively
"""

import asyncio
import httpx
import json
import uuid
from datetime import datetime, timezone, timedelta
from pymongo import MongoClient
import os
from dotenv import load_dotenv

# Load environment variables
load_dotenv('/app/backend/.env')

# Configuration
BACKEND_URL = "https://biz-health-app.preview.emergentagent.com/api"
MONGO_URL = os.environ.get('MONGO_URL', 'mongodb://localhost:27017')
DB_NAME = os.environ.get('DB_NAME', 'test_database')

class BizPulseAPITester:
    def __init__(self):
        self.client = httpx.AsyncClient(timeout=30.0)
        self.mongo_client = MongoClient(MONGO_URL)
        self.db = self.mongo_client[DB_NAME]
        self.test_user_id = None
        self.test_session_token = None
        self.test_results = []
        
    async def setup_test_user(self):
        """Create a test user and session in MongoDB"""
        print("🔧 Setting up test user and session...")
        
        # Create test user
        self.test_user_id = f"user_{uuid.uuid4().hex[:12]}"
        test_user = {
            "user_id": self.test_user_id,
            "email": "test@bizpulse.com",
            "name": "Test User",
            "picture": "https://example.com/avatar.jpg",
            "created_at": datetime.now(timezone.utc)
        }
        
        # Insert user
        self.db.users.insert_one(test_user)
        
        # Create session
        self.test_session_token = f"session_{uuid.uuid4().hex}"
        test_session = {
            "user_id": self.test_user_id,
            "session_token": self.test_session_token,
            "expires_at": datetime.now(timezone.utc) + timedelta(days=7),
            "created_at": datetime.now(timezone.utc)
        }
        
        self.db.user_sessions.insert_one(test_session)
        print(f"✅ Test user created: {self.test_user_id}")
        print(f"✅ Test session token: {self.test_session_token}")
        
    def get_auth_headers(self):
        """Get authorization headers for authenticated requests"""
        return {"Authorization": f"Bearer {self.test_session_token}"}
        
    async def test_health_check(self):
        """Test the health check endpoint"""
        print("\n🔍 Testing Health Check...")
        try:
            response = await self.client.get(f"{BACKEND_URL}/")
            if response.status_code == 200:
                data = response.json()
                if data.get("status") == "ok":
                    self.log_result("Health Check", True, "API is responding correctly")
                else:
                    self.log_result("Health Check", False, f"Unexpected response: {data}")
            else:
                self.log_result("Health Check", False, f"Status code: {response.status_code}")
        except Exception as e:
            self.log_result("Health Check", False, f"Connection error: {str(e)}")
    
    async def test_auth_endpoints(self):
        """Test authentication endpoints"""
        print("\n🔐 Testing Authentication Endpoints...")
        
        # Test GET /auth/me with valid token
        try:
            response = await self.client.get(
                f"{BACKEND_URL}/auth/me",
                headers=self.get_auth_headers()
            )
            if response.status_code == 200:
                data = response.json()
                if data.get("user_id") == self.test_user_id:
                    self.log_result("Auth - Get Current User", True, "Successfully retrieved user data")
                else:
                    self.log_result("Auth - Get Current User", False, f"Wrong user data: {data}")
            else:
                self.log_result("Auth - Get Current User", False, f"Status code: {response.status_code}")
        except Exception as e:
            self.log_result("Auth - Get Current User", False, f"Error: {str(e)}")
        
        # Test GET /auth/me without token
        try:
            response = await self.client.get(f"{BACKEND_URL}/auth/me")
            if response.status_code == 401:
                self.log_result("Auth - Unauthorized Access", True, "Correctly rejected unauthorized request")
            else:
                self.log_result("Auth - Unauthorized Access", False, f"Should return 401, got {response.status_code}")
        except Exception as e:
            self.log_result("Auth - Unauthorized Access", False, f"Error: {str(e)}")
        
        # Test POST /auth/logout
        try:
            response = await self.client.post(
                f"{BACKEND_URL}/auth/logout",
                headers=self.get_auth_headers()
            )
            if response.status_code == 200:
                self.log_result("Auth - Logout", True, "Successfully logged out")
                # Recreate session for further tests
                await self.setup_test_user()
            else:
                self.log_result("Auth - Logout", False, f"Status code: {response.status_code}")
        except Exception as e:
            self.log_result("Auth - Logout", False, f"Error: {str(e)}")
    
    async def test_dashboard_api(self):
        """Test dashboard endpoint"""
        print("\n📊 Testing Dashboard API...")
        
        try:
            response = await self.client.get(
                f"{BACKEND_URL}/dashboard",
                headers=self.get_auth_headers()
            )
            if response.status_code == 200:
                data = response.json()
                required_fields = [
                    "today_revenue", "today_expenses", "pending_payments",
                    "leads_count", "overdue_tasks", "cash_runway_days", "status"
                ]
                
                missing_fields = [field for field in required_fields if field not in data]
                if not missing_fields:
                    # Validate data types
                    if (isinstance(data["today_revenue"], (int, float)) and
                        isinstance(data["today_expenses"], (int, float)) and
                        isinstance(data["status"], str) and
                        data["status"] in ["green", "yellow", "red"]):
                        self.log_result("Dashboard API", True, f"All fields present with correct data types: {data}")
                    else:
                        self.log_result("Dashboard API", False, f"Invalid data types in response: {data}")
                else:
                    self.log_result("Dashboard API", False, f"Missing fields: {missing_fields}")
            else:
                self.log_result("Dashboard API", False, f"Status code: {response.status_code}")
        except Exception as e:
            self.log_result("Dashboard API", False, f"Error: {str(e)}")
    
    async def test_income_endpoints(self):
        """Test income tracking endpoints"""
        print("\n💰 Testing Income Endpoints...")
        
        # Test POST /income
        income_data = {
            "amount": 1500.00,
            "category": "Consulting",
            "note": "Client project payment",
            "date": "2024-01-15"
        }
        
        try:
            response = await self.client.post(
                f"{BACKEND_URL}/income",
                headers=self.get_auth_headers(),
                params=income_data
            )
            if response.status_code == 200:
                data = response.json()
                if "income" in data and data["income"]["amount"] == 1500.00:
                    self.log_result("Income - Create", True, "Successfully created income entry")
                else:
                    self.log_result("Income - Create", False, f"Unexpected response: {data}")
            else:
                self.log_result("Income - Create", False, f"Status code: {response.status_code}, Response: {response.text}")
        except Exception as e:
            self.log_result("Income - Create", False, f"Error: {str(e)}")
        
        # Test GET /income
        try:
            response = await self.client.get(
                f"{BACKEND_URL}/income",
                headers=self.get_auth_headers()
            )
            if response.status_code == 200:
                data = response.json()
                if "income" in data and isinstance(data["income"], list):
                    self.log_result("Income - Get All", True, f"Retrieved {len(data['income'])} income entries")
                else:
                    self.log_result("Income - Get All", False, f"Unexpected response format: {data}")
            else:
                self.log_result("Income - Get All", False, f"Status code: {response.status_code}")
        except Exception as e:
            self.log_result("Income - Get All", False, f"Error: {str(e)}")
        
        # Test GET /income with date filtering
        try:
            response = await self.client.get(
                f"{BACKEND_URL}/income",
                headers=self.get_auth_headers(),
                params={"start_date": "2024-01-01", "end_date": "2024-01-31"}
            )
            if response.status_code == 200:
                data = response.json()
                if "income" in data:
                    self.log_result("Income - Date Filter", True, f"Date filtering works, got {len(data['income'])} entries")
                else:
                    self.log_result("Income - Date Filter", False, f"Unexpected response: {data}")
            else:
                self.log_result("Income - Date Filter", False, f"Status code: {response.status_code}")
        except Exception as e:
            self.log_result("Income - Date Filter", False, f"Error: {str(e)}")
    
    async def test_expense_endpoints(self):
        """Test expense tracking endpoints"""
        print("\n💸 Testing Expense Endpoints...")
        
        # Test POST /expenses
        expense_data = {
            "amount": 250.00,
            "category": "Office Supplies",
            "note": "Monthly stationery purchase",
            "date": "2024-01-15"
        }
        
        try:
            response = await self.client.post(
                f"{BACKEND_URL}/expenses",
                headers=self.get_auth_headers(),
                params=expense_data
            )
            if response.status_code == 200:
                data = response.json()
                if "expense" in data and data["expense"]["amount"] == 250.00:
                    self.log_result("Expense - Create", True, "Successfully created expense entry")
                else:
                    self.log_result("Expense - Create", False, f"Unexpected response: {data}")
            else:
                self.log_result("Expense - Create", False, f"Status code: {response.status_code}, Response: {response.text}")
        except Exception as e:
            self.log_result("Expense - Create", False, f"Error: {str(e)}")
        
        # Test GET /expenses
        try:
            response = await self.client.get(
                f"{BACKEND_URL}/expenses",
                headers=self.get_auth_headers()
            )
            if response.status_code == 200:
                data = response.json()
                if "expenses" in data and isinstance(data["expenses"], list):
                    self.log_result("Expense - Get All", True, f"Retrieved {len(data['expenses'])} expense entries")
                else:
                    self.log_result("Expense - Get All", False, f"Unexpected response format: {data}")
            else:
                self.log_result("Expense - Get All", False, f"Status code: {response.status_code}")
        except Exception as e:
            self.log_result("Expense - Get All", False, f"Error: {str(e)}")
    
    async def test_client_endpoints(self):
        """Test client management endpoints"""
        print("\n👥 Testing Client Endpoints...")
        
        # Test POST /clients
        client_data = {
            "name": "Acme Corporation",
            "contact": "john@acme.com",
            "payment_status": "pending",
            "pending_amount": 5000.00,
            "notes": "Important client for Q1"
        }
        
        try:
            response = await self.client.post(
                f"{BACKEND_URL}/clients",
                headers=self.get_auth_headers(),
                params=client_data
            )
            if response.status_code == 200:
                data = response.json()
                if "client" in data and data["client"]["name"] == "Acme Corporation":
                    self.log_result("Client - Create", True, "Successfully created client")
                else:
                    self.log_result("Client - Create", False, f"Unexpected response: {data}")
            else:
                self.log_result("Client - Create", False, f"Status code: {response.status_code}, Response: {response.text}")
        except Exception as e:
            self.log_result("Client - Create", False, f"Error: {str(e)}")
        
        # Test GET /clients
        try:
            response = await self.client.get(
                f"{BACKEND_URL}/clients",
                headers=self.get_auth_headers()
            )
            if response.status_code == 200:
                data = response.json()
                if "clients" in data and isinstance(data["clients"], list):
                    self.log_result("Client - Get All", True, f"Retrieved {len(data['clients'])} clients")
                else:
                    self.log_result("Client - Get All", False, f"Unexpected response format: {data}")
            else:
                self.log_result("Client - Get All", False, f"Status code: {response.status_code}")
        except Exception as e:
            self.log_result("Client - Get All", False, f"Error: {str(e)}")
    
    async def test_goal_endpoints(self):
        """Test goals tracking endpoints"""
        print("\n🎯 Testing Goal Endpoints...")
        
        # Test POST /goals
        goal_data = {
            "month": "2024-01",
            "revenue_target": 10000.00,
            "expense_limit": 3000.00,
            "customer_target": 5
        }
        
        try:
            response = await self.client.post(
                f"{BACKEND_URL}/goals",
                headers=self.get_auth_headers(),
                params=goal_data
            )
            if response.status_code == 200:
                data = response.json()
                if "message" in data and ("created" in data["message"] or "updated" in data["message"]):
                    self.log_result("Goal - Create", True, "Successfully created/updated goal")
                else:
                    self.log_result("Goal - Create", False, f"Unexpected response: {data}")
            else:
                self.log_result("Goal - Create", False, f"Status code: {response.status_code}, Response: {response.text}")
        except Exception as e:
            self.log_result("Goal - Create", False, f"Error: {str(e)}")
        
        # Test GET /goals/{month}
        try:
            response = await self.client.get(
                f"{BACKEND_URL}/goals/2024-01",
                headers=self.get_auth_headers()
            )
            if response.status_code == 200:
                data = response.json()
                if "goal" in data and "actuals" in data:
                    if data["goal"] and data["goal"]["revenue_target"] == 10000.00:
                        self.log_result("Goal - Get Month", True, f"Retrieved goal with actuals: {data}")
                    else:
                        self.log_result("Goal - Get Month", False, f"Goal data incorrect: {data}")
                else:
                    self.log_result("Goal - Get Month", False, f"Missing goal or actuals: {data}")
            else:
                self.log_result("Goal - Get Month", False, f"Status code: {response.status_code}")
        except Exception as e:
            self.log_result("Goal - Get Month", False, f"Error: {str(e)}")
    
    async def test_task_endpoints(self):
        """Test task management endpoints"""
        print("\n✅ Testing Task Endpoints...")
        
        # Test POST /tasks
        task_data = {
            "title": "Follow up with Acme Corp",
            "description": "Discuss Q2 contract renewal",
            "priority": "high",
            "deadline": "2024-02-01"
        }
        
        try:
            response = await self.client.post(
                f"{BACKEND_URL}/tasks",
                headers=self.get_auth_headers(),
                params=task_data
            )
            if response.status_code == 200:
                data = response.json()
                if "task" in data and data["task"]["title"] == "Follow up with Acme Corp":
                    self.log_result("Task - Create", True, "Successfully created task")
                else:
                    self.log_result("Task - Create", False, f"Unexpected response: {data}")
            else:
                self.log_result("Task - Create", False, f"Status code: {response.status_code}, Response: {response.text}")
        except Exception as e:
            self.log_result("Task - Create", False, f"Error: {str(e)}")
        
        # Test GET /tasks
        try:
            response = await self.client.get(
                f"{BACKEND_URL}/tasks",
                headers=self.get_auth_headers()
            )
            if response.status_code == 200:
                data = response.json()
                if "tasks" in data and isinstance(data["tasks"], list):
                    self.log_result("Task - Get All", True, f"Retrieved {len(data['tasks'])} tasks")
                else:
                    self.log_result("Task - Get All", False, f"Unexpected response format: {data}")
            else:
                self.log_result("Task - Get All", False, f"Status code: {response.status_code}")
        except Exception as e:
            self.log_result("Task - Get All", False, f"Error: {str(e)}")
        
        # Test GET /tasks with status filter
        try:
            response = await self.client.get(
                f"{BACKEND_URL}/tasks",
                headers=self.get_auth_headers(),
                params={"status": "pending"}
            )
            if response.status_code == 200:
                data = response.json()
                if "tasks" in data:
                    self.log_result("Task - Status Filter", True, f"Status filtering works, got {len(data['tasks'])} pending tasks")
                else:
                    self.log_result("Task - Status Filter", False, f"Unexpected response: {data}")
            else:
                self.log_result("Task - Status Filter", False, f"Status code: {response.status_code}")
        except Exception as e:
            self.log_result("Task - Status Filter", False, f"Error: {str(e)}")
    
    async def test_insights_endpoint(self):
        """Test smart insights generation"""
        print("\n🧠 Testing Insights Endpoint...")
        
        try:
            response = await self.client.get(
                f"{BACKEND_URL}/insights",
                headers=self.get_auth_headers()
            )
            if response.status_code == 200:
                data = response.json()
                if "insights" in data and isinstance(data["insights"], list):
                    self.log_result("Insights - Generate", True, f"Generated {len(data['insights'])} insights")
                    
                    # Validate insight structure if any insights exist
                    if data["insights"]:
                        insight = data["insights"][0]
                        required_fields = ["type", "message"]
                        if all(field in insight for field in required_fields):
                            self.log_result("Insights - Structure", True, "Insights have correct structure")
                        else:
                            self.log_result("Insights - Structure", False, f"Missing fields in insight: {insight}")
                    else:
                        self.log_result("Insights - Structure", True, "No insights generated (expected for new user)")
                else:
                    self.log_result("Insights - Generate", False, f"Unexpected response format: {data}")
            else:
                self.log_result("Insights - Generate", False, f"Status code: {response.status_code}")
        except Exception as e:
            self.log_result("Insights - Generate", False, f"Error: {str(e)}")
    
    def log_result(self, test_name, success, message):
        """Log test result"""
        status = "✅ PASS" if success else "❌ FAIL"
        print(f"{status} {test_name}: {message}")
        self.test_results.append({
            "test": test_name,
            "success": success,
            "message": message
        })
    
    def cleanup(self):
        """Clean up test data"""
        print("\n🧹 Cleaning up test data...")
        if self.test_user_id:
            # Remove test user and related data
            self.db.users.delete_many({"user_id": self.test_user_id})
            self.db.user_sessions.delete_many({"user_id": self.test_user_id})
            self.db.income.delete_many({"user_id": self.test_user_id})
            self.db.expenses.delete_many({"user_id": self.test_user_id})
            self.db.clients.delete_many({"user_id": self.test_user_id})
            self.db.goals.delete_many({"user_id": self.test_user_id})
            self.db.tasks.delete_many({"user_id": self.test_user_id})
            print("✅ Test data cleaned up")
    
    async def run_all_tests(self):
        """Run all tests"""
        print("🚀 Starting BizPulse Backend API Tests...")
        print(f"🔗 Backend URL: {BACKEND_URL}")
        
        try:
            await self.setup_test_user()
            
            # Run all tests
            await self.test_health_check()
            await self.test_auth_endpoints()
            await self.test_dashboard_api()
            await self.test_income_endpoints()
            await self.test_expense_endpoints()
            await self.test_client_endpoints()
            await self.test_goal_endpoints()
            await self.test_task_endpoints()
            await self.test_insights_endpoint()
            
        finally:
            self.cleanup()
            await self.client.aclose()
            self.mongo_client.close()
        
        # Print summary
        print("\n" + "="*60)
        print("📊 TEST SUMMARY")
        print("="*60)
        
        passed = sum(1 for result in self.test_results if result["success"])
        total = len(self.test_results)
        
        print(f"Total Tests: {total}")
        print(f"Passed: {passed}")
        print(f"Failed: {total - passed}")
        print(f"Success Rate: {(passed/total)*100:.1f}%")
        
        if total - passed > 0:
            print("\n❌ FAILED TESTS:")
            for result in self.test_results:
                if not result["success"]:
                    print(f"  • {result['test']}: {result['message']}")
        
        return self.test_results

async def main():
    """Main test runner"""
    tester = BizPulseAPITester()
    results = await tester.run_all_tests()
    return results

if __name__ == "__main__":
    asyncio.run(main())