import sqlite3
from passlib.context import CryptContext

DB_FILE = "freightflick.db"

def test():
    try:
        pwd_context = CryptContext(schemes=["bcrypt"], deprecated="auto")
        hashed_pw = pwd_context.hash("password")
        print("Hash success:", hashed_pw[:10])
        
        conn = sqlite3.connect(DB_FILE)
        cursor = conn.cursor()
        cursor.execute("SELECT id FROM users WHERE email = ?", ("test4@test.com",))
        if cursor.fetchone():
            print("Email already registered")
            return
            
        cursor = conn.execute("INSERT INTO users (email, password_hash) VALUES (?, ?)", ("test4@test.com", hashed_pw))
        conn.commit()
        user_id = cursor.lastrowid
        print("User inserted:", user_id)
        
        conn.execute("INSERT INTO preferences (user_id, min_rate_per_mile, truck_type) VALUES (?, 2.0, 'Dry Van')", (user_id,))
        conn.commit()
        print("Preferences inserted")
        
    except Exception as e:
        import traceback
        traceback.print_exc()

test()
