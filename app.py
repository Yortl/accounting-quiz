"""会计知识答题 — single-user quiz app with server-side progress."""
import json
import sqlite3
from pathlib import Path

from fastapi import FastAPI, HTTPException, Request
from fastapi.responses import FileResponse, JSONResponse
from fastapi.staticfiles import StaticFiles

BASE = Path(__file__).parent
DB = BASE / "data" / "state.db"

app = FastAPI(title="会计知识答题")


def db():
    con = sqlite3.connect(DB, timeout=5)
    con.execute("CREATE TABLE IF NOT EXISTS kv (k TEXT PRIMARY KEY, v TEXT NOT NULL)")
    return con


@app.get("/api/questions")
def questions():
    return FileResponse(BASE / "data" / "questions.json", media_type="application/json",
                        headers={"Cache-Control": "no-cache"})


@app.get("/api/state")
def get_state():
    with db() as con:
        row = con.execute("SELECT v FROM kv WHERE k='state'").fetchone()
    if not row:
        return JSONResponse({"answers": {}, "last": None, "updated": 0})
    return JSONResponse(json.loads(row[0]))


@app.put("/api/state")
async def put_state(request: Request):
    body = await request.body()
    if len(body) > 2_000_000:
        raise HTTPException(413, "state too large")
    try:
        state = json.loads(body)
    except json.JSONDecodeError:
        raise HTTPException(400, "bad json")
    if not isinstance(state, dict) or not isinstance(state.get("answers", {}), dict):
        raise HTTPException(400, "bad state")
    state["updated"] = int(state.get("updated") or 0)
    with db() as con:
        con.execute("INSERT INTO kv(k, v) VALUES('state', ?) "
                    "ON CONFLICT(k) DO UPDATE SET v=excluded.v",
                    (json.dumps(state, ensure_ascii=False, separators=(",", ":")),))
    return {"ok": True, "updated": state["updated"]}


app.mount("/static", StaticFiles(directory=BASE / "static"), name="static")


@app.get("/")
def index():
    return FileResponse(BASE / "static" / "index.html", headers={"Cache-Control": "no-store"})
