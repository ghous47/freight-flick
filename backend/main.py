from fastapi import FastAPI, Depends, HTTPException, status
from fastapi.middleware.cors import CORSMiddleware
from fastapi.security import OAuth2PasswordBearer, OAuth2PasswordRequestForm
from fastapi.staticfiles import StaticFiles
from fastapi.responses import FileResponse, RedirectResponse
from pydantic import BaseModel
from passlib.context import CryptContext
import bcrypt
from jose import JWTError, jwt
import sqlite3
from typing import Optional
from datetime import datetime, timedelta
import insights
import os

app = FastAPI(title="Freight Flick API")

# Serve the extension folder as static files (for admin panel)
_ext_dir = os.path.join(os.path.dirname(__file__), '..', 'extension')
_ext_dir = os.path.abspath(_ext_dir)
if os.path.isdir(_ext_dir):
    app.mount("/panel", StaticFiles(directory=_ext_dir, html=True), name="extension")

@app.get("/admin", include_in_schema=False)
def admin_redirect():
    return RedirectResponse(url="/panel/admin.html")

# Add CORS so Chrome Extension can hit the API
# Trigger test reload
app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],  # In production, restrict this
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

DB_FILE = "freightflick.db"
SECRET_KEY = "freight_flick_super_secret_key"
ALGORITHM = "HS256"
ACCESS_TOKEN_EXPIRE_MINUTES = 60 * 24 * 7 # 1 week

# Use PBKDF2 for new hashes to avoid passlib+bcrypt backend issues.
pwd_context = CryptContext(schemes=["pbkdf2_sha256"], deprecated="auto")
oauth2_scheme = OAuth2PasswordBearer(tokenUrl="/api/login")

def get_db():
    conn = sqlite3.connect(DB_FILE, check_same_thread=False)
    conn.row_factory = sqlite3.Row
    try:
        yield conn
    finally:
        conn.close()

def verify_password(plain_password, hashed_password):
    # Primary path for current hashes.
    try:
        return pwd_context.verify(plain_password, hashed_password)
    except Exception:
        pass

    # Legacy fallback for existing bcrypt hashes already stored in DB.
    if isinstance(hashed_password, bytes):
        hashed_bytes = hashed_password
    else:
        hashed_bytes = hashed_password.encode("utf-8")

    if not hashed_bytes.startswith((b"$2a$", b"$2b$", b"$2y$")):
        return False

    plain_bytes = plain_password.encode("utf-8")
    try:
        return bcrypt.checkpw(plain_bytes, hashed_bytes)
    except ValueError:
        # bcrypt 5.x raises for >72 bytes; old hashes effectively used truncation.
        try:
            return bcrypt.checkpw(plain_bytes[:72], hashed_bytes)
        except Exception:
            return False
    except Exception:
        return False

def get_password_hash(password):
    return pwd_context.hash(password)

def create_access_token(data: dict, expires_delta: Optional[timedelta] = None):
    to_encode = data.copy()
    if expires_delta:
        expire = datetime.utcnow() + expires_delta
    else:
        expire = datetime.utcnow() + timedelta(minutes=15)
    to_encode.update({"exp": expire})
    encoded_jwt = jwt.encode(to_encode, SECRET_KEY, algorithm=ALGORITHM)
    return encoded_jwt

def get_current_user(token: str = Depends(oauth2_scheme), db: sqlite3.Connection = Depends(get_db)):
    credentials_exception = HTTPException(
        status_code=status.HTTP_401_UNAUTHORIZED,
        detail="Could not validate credentials",
        headers={"WWW-Authenticate": "Bearer"},
    )
    try:
        payload = jwt.decode(token, SECRET_KEY, algorithms=[ALGORITHM])
        user_id: str = payload.get("sub")
        if user_id is None:
            raise credentials_exception
    except JWTError:
        raise credentials_exception
    
    cursor = db.execute("SELECT * FROM users WHERE id = ?", (int(user_id),))
    user = cursor.fetchone()
    if user is None:
        raise credentials_exception
    return dict(user)

# Pydantic Models for validation
class LoadCheckRequest(BaseModel):
    id: str
    origin: str
    destination: str
    rate: float
    truck_type: str
    phone: str
    distance: float = 1.0

class InsightRequest(BaseModel):
    origin: str
    destination: str
    rate: float
    distance: float
    truck_type: str
    weight: float = 0
    deadhead: float = 0
    fuel_rate: float = 4.20

class PreferenceUpdate(BaseModel):
    min_rate_per_mile: float
    truck_type: str

class UserCreate(BaseModel):
    email: str
    password: str

class Token(BaseModel):
    access_token: str
    token_type: str

@app.on_event("startup")
def startup_db():
    conn = sqlite3.connect(DB_FILE)
    conn.row_factory = sqlite3.Row
    cursor = conn.cursor()
    # Ensure tables exist (matching the architecture plan)
    cursor.execute("""
    CREATE TABLE IF NOT EXISTS users (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        email TEXT UNIQUE NOT NULL,
        password_hash TEXT NOT NULL,
        is_admin INTEGER NOT NULL DEFAULT 0,
        created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
    )
    """)

    # Schema migration: add is_admin if missing
    cursor.execute("PRAGMA table_info(users)")
    user_columns = {row["name"] for row in cursor.fetchall()}
    if "is_admin" not in user_columns:
        cursor.execute("ALTER TABLE users ADD COLUMN is_admin INTEGER NOT NULL DEFAULT 0")
    cursor.execute("""
    CREATE TABLE IF NOT EXISTS preferences (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        user_id INTEGER NOT NULL UNIQUE,
        min_rate_per_mile REAL,
        truck_type TEXT CHECK(truck_type IN ('Dry Van', 'Reefer', 'Flatbed')),
        preferred_origin TEXT,
        preferred_destination TEXT,
        created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
        FOREIGN KEY(user_id) REFERENCES users(id) ON DELETE CASCADE
    )
    """)
    cursor.execute("""
    CREATE TABLE IF NOT EXISTS loads (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        user_id INTEGER NOT NULL,
        load_board_id TEXT,
        origin TEXT,
        destination TEXT,
        rate REAL,
        distance REAL,
        truck_type TEXT,
        broker_phone TEXT,
        scraped_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
        FOREIGN KEY(user_id) REFERENCES users(id) ON DELETE CASCADE
    )
    """)

    # Lightweight schema migration for existing local DBs.
    cursor.execute("PRAGMA table_info(loads)")
    load_columns = {row["name"] for row in cursor.fetchall()}
    if "user_id" not in load_columns:
        cursor.execute("ALTER TABLE loads ADD COLUMN user_id INTEGER")
    if "load_board_id" not in load_columns:
        cursor.execute("ALTER TABLE loads ADD COLUMN load_board_id TEXT")
    if "origin" not in load_columns:
        cursor.execute("ALTER TABLE loads ADD COLUMN origin TEXT")
    if "destination" not in load_columns:
        cursor.execute("ALTER TABLE loads ADD COLUMN destination TEXT")
    if "rate" not in load_columns:
        cursor.execute("ALTER TABLE loads ADD COLUMN rate REAL")
    if "distance" not in load_columns:
        cursor.execute("ALTER TABLE loads ADD COLUMN distance REAL")
    if "truck_type" not in load_columns:
        cursor.execute("ALTER TABLE loads ADD COLUMN truck_type TEXT")
    if "broker_phone" not in load_columns:
        cursor.execute("ALTER TABLE loads ADD COLUMN broker_phone TEXT")
    if "scraped_at" not in load_columns:
        cursor.execute("ALTER TABLE loads ADD COLUMN scraped_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP")

    # Create demo/admin user if not exists
    cursor.execute("SELECT id FROM users WHERE email = 'demo@freightflick.com'")
    demo_user = cursor.fetchone()
    if not demo_user:
        hashed_pw = get_password_hash("demo")
        cursor.execute("INSERT INTO users (email, password_hash, is_admin) VALUES ('demo@freightflick.com', ?, 1)", (hashed_pw,))
        demo_user_id = cursor.lastrowid
        cursor.execute("INSERT INTO preferences (user_id, min_rate_per_mile, truck_type) VALUES (?, 2.50, 'Dry Van')", (demo_user_id,))
    else:
        demo_user_id = demo_user["id"]
        # Ensure demo user is always admin
        cursor.execute("UPDATE users SET is_admin = 1 WHERE id = ?", (demo_user_id,))

    # Backfill legacy rows that existed before user_id support.
    cursor.execute("UPDATE loads SET user_id = ? WHERE user_id IS NULL OR user_id = 0", (demo_user_id,))

    # Avoid duplicate records for the same board load per user.
    cursor.execute("""
        CREATE UNIQUE INDEX IF NOT EXISTS idx_loads_user_board
        ON loads(user_id, load_board_id)
        WHERE load_board_id IS NOT NULL
    """)

    conn.commit()
    conn.close()

@app.post("/api/register", response_model=Token)
def register(user: UserCreate, db: sqlite3.Connection = Depends(get_db)):
    cursor = db.execute("SELECT id FROM users WHERE email = ?", (user.email,))
    if cursor.fetchone():
        raise HTTPException(status_code=400, detail="Email already registered")
        
    hashed_pw = get_password_hash(user.password)
    cursor = db.execute("INSERT INTO users (email, password_hash) VALUES (?, ?)", (user.email, hashed_pw))
    db.commit()
    user_id = cursor.lastrowid
    
    # Init default prefs
    db.execute("INSERT INTO preferences (user_id, min_rate_per_mile, truck_type) VALUES (?, 2.0, 'Dry Van')", (user_id,))
    db.commit()
    
    access_token_expires = timedelta(minutes=ACCESS_TOKEN_EXPIRE_MINUTES)
    access_token = create_access_token(
        data={"sub": str(user_id)}, expires_delta=access_token_expires
    )
    return {"access_token": access_token, "token_type": "bearer"}

@app.post("/api/login", response_model=Token)
def login(form_data: OAuth2PasswordRequestForm = Depends(), db: sqlite3.Connection = Depends(get_db)):
    cursor = db.execute("SELECT * FROM users WHERE email = ?", (form_data.username,))
    user = cursor.fetchone()
    if not user or not verify_password(form_data.password, user['password_hash']):
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Incorrect email or password",
            headers={"WWW-Authenticate": "Bearer"},
        )
        
    access_token_expires = timedelta(minutes=ACCESS_TOKEN_EXPIRE_MINUTES)
    access_token = create_access_token(
        data={"sub": str(user['id'])}, expires_delta=access_token_expires
    )
    return {"access_token": access_token, "token_type": "bearer"}

@app.get("/api/preferences")
def get_preferences(current_user: dict = Depends(get_current_user), db: sqlite3.Connection = Depends(get_db)):
    cursor = db.execute("SELECT * FROM preferences WHERE user_id = ?", (current_user['id'],))
    pref = cursor.fetchone()
    if pref:
        return dict(pref)
    return {}

@app.post("/api/preferences")
def update_preferences(pref: PreferenceUpdate, current_user: dict = Depends(get_current_user), db: sqlite3.Connection = Depends(get_db)):
    db.execute("""
        UPDATE preferences 
        SET min_rate_per_mile = ?, truck_type = ?, preferred_origin = NULL, preferred_destination = NULL
        WHERE user_id = ?
    """, (pref.min_rate_per_mile, pref.truck_type, current_user['id']))
    db.commit()
    return {"status": "success"}

@app.post("/api/evaluate-load")
def evaluate_load(load: LoadCheckRequest, current_user: dict = Depends(get_current_user), db: sqlite3.Connection = Depends(get_db)):
    cursor = db.execute("SELECT * FROM preferences WHERE user_id = ?", (current_user['id'],))
    pref = cursor.fetchone()
    
    if not pref:
        return {"isMatch": False, "reason": "No preferences set"}
        
    rate_per_mile = load.rate / load.distance if load.distance > 0 else load.rate
    min_rate_per_mile = float(pref['min_rate_per_mile'] or 0)

    # Match loads when RPM is equal to or greater than the configured minimum.
    rpm_matches = rate_per_mile >= min_rate_per_mile
    truck_matches = load.truck_type == pref['truck_type']
    is_match = rpm_matches and truck_matches
        
    if is_match:
        # Save or refresh load in local DB so dashboard shows the latest snapshot.
        existing = db.execute(
            "SELECT id FROM loads WHERE user_id = ? AND load_board_id = ?",
            (current_user['id'], load.id)
        ).fetchone()

        if existing:
            db.execute("""
                UPDATE loads
                SET origin = ?, destination = ?, rate = ?, distance = ?, truck_type = ?, broker_phone = ?, scraped_at = CURRENT_TIMESTAMP
                WHERE id = ?
            """, (load.origin, load.destination, load.rate, load.distance, load.truck_type, load.phone, existing["id"]))
        else:
            db.execute("""
                INSERT INTO loads (user_id, load_board_id, origin, destination, rate, distance, truck_type, broker_phone)
                VALUES (?, ?, ?, ?, ?, ?, ?, ?)
            """, (current_user['id'], load.id, load.origin, load.destination, load.rate, load.distance, load.truck_type, load.phone))
        db.commit()
        
    return {"isMatch": is_match, "score": 100 if is_match else 0}

@app.post("/api/load-insights")
def get_load_insights(req: InsightRequest, current_user: dict = Depends(get_current_user)):
    market_rate = insights.calculate_market_rate(req.origin, req.destination, req.truck_type)
    
    load_data = {
        "rate": req.rate,
        "distance": req.distance,
        "origin": req.origin,
        "destination": req.destination,
        "truck_type": req.truck_type,
        "weight": req.weight,
        "deadhead": req.deadhead,
        "fuel_rate": req.fuel_rate
    }
    
    advice = insights.generate_negotiation_advice(load_data, market_rate)
    return advice

@app.get("/api/loads")
def get_loads(current_user: dict = Depends(get_current_user), db: sqlite3.Connection = Depends(get_db)):
    cursor = db.execute("SELECT * FROM loads WHERE user_id = ? ORDER BY scraped_at DESC", (current_user['id'],))
    loads = cursor.fetchall()
    return [dict(load) for load in loads]

# ─── Admin Auth ───────────────────────────────────────────────────────────────

def get_current_admin(current_user: dict = Depends(get_current_user)):
    if not current_user.get('is_admin'):
        raise HTTPException(status_code=status.HTTP_403_FORBIDDEN, detail="Admin access required")
    return current_user

# ─── Admin Endpoints ──────────────────────────────────────────────────────────

@app.get("/api/admin/stats")
def admin_stats(admin: dict = Depends(get_current_admin), db: sqlite3.Connection = Depends(get_db)):
    total_users = db.execute("SELECT COUNT(*) as c FROM users").fetchone()["c"]
    total_loads = db.execute("SELECT COUNT(*) as c FROM loads").fetchone()["c"]
    total_matched = db.execute("SELECT COUNT(*) as c FROM loads WHERE rate > 0").fetchone()["c"]
    avg_rate = db.execute("SELECT AVG(rate) as a FROM loads WHERE rate > 0").fetchone()["a"] or 0
    avg_rpm = db.execute("""
        SELECT AVG(rate / NULLIF(distance, 0)) as a FROM loads WHERE rate > 0 AND distance > 0
    """).fetchone()["a"] or 0
    newest_load = db.execute("SELECT scraped_at FROM loads ORDER BY scraped_at DESC LIMIT 1").fetchone()
    return {
        "total_users": total_users,
        "total_loads": total_loads,
        "total_matched": total_matched,
        "avg_rate": round(avg_rate, 2),
        "avg_rpm": round(avg_rpm, 2),
        "last_activity": newest_load["scraped_at"] if newest_load else None
    }

@app.get("/api/admin/users")
def admin_get_users(admin: dict = Depends(get_current_admin), db: sqlite3.Connection = Depends(get_db)):
    rows = db.execute("""
        SELECT u.id, u.email, u.is_admin, u.created_at,
               COUNT(l.id) as load_count,
               p.min_rate_per_mile, p.truck_type
        FROM users u
        LEFT JOIN loads l ON l.user_id = u.id
        LEFT JOIN preferences p ON p.user_id = u.id
        GROUP BY u.id
        ORDER BY u.created_at DESC
    """).fetchall()
    return [dict(r) for r in rows]

@app.delete("/api/admin/users/{user_id}")
def admin_delete_user(user_id: int, admin: dict = Depends(get_current_admin), db: sqlite3.Connection = Depends(get_db)):
    if user_id == admin['id']:
        raise HTTPException(status_code=400, detail="Cannot delete your own admin account")
    existing = db.execute("SELECT id FROM users WHERE id = ?", (user_id,)).fetchone()
    if not existing:
        raise HTTPException(status_code=404, detail="User not found")
    db.execute("DELETE FROM users WHERE id = ?", (user_id,))
    db.commit()
    return {"status": "deleted", "user_id": user_id}

@app.get("/api/admin/loads")
def admin_get_loads(admin: dict = Depends(get_current_admin), db: sqlite3.Connection = Depends(get_db)):
    rows = db.execute("""
        SELECT l.*, u.email as user_email
        FROM loads l
        JOIN users u ON u.id = l.user_id
        ORDER BY l.scraped_at DESC
    """).fetchall()
    return [dict(r) for r in rows]

@app.delete("/api/admin/loads/{load_id}")
def admin_delete_load(load_id: int, admin: dict = Depends(get_current_admin), db: sqlite3.Connection = Depends(get_db)):
    existing = db.execute("SELECT id FROM loads WHERE id = ?", (load_id,)).fetchone()
    if not existing:
        raise HTTPException(status_code=404, detail="Load not found")
    db.execute("DELETE FROM loads WHERE id = ?", (load_id,))
    db.commit()
    return {"status": "deleted", "load_id": load_id}

@app.post("/api/admin/users/{user_id}/toggle-admin")
def admin_toggle_admin(user_id: int, admin: dict = Depends(get_current_admin), db: sqlite3.Connection = Depends(get_db)):
    if user_id == admin['id']:
        raise HTTPException(status_code=400, detail="Cannot modify your own admin status")
    user = db.execute("SELECT id, is_admin FROM users WHERE id = ?", (user_id,)).fetchone()
    if not user:
        raise HTTPException(status_code=404, detail="User not found")
    new_status = 0 if user['is_admin'] else 1
    db.execute("UPDATE users SET is_admin = ? WHERE id = ?", (new_status, user_id))
    db.commit()
    return {"status": "updated", "is_admin": new_status}

if __name__ == "__main__":
    import uvicorn
    uvicorn.run("main:app", host="127.0.0.1", port=8000, reload=True)
