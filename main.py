import json
import time
from pathlib import Path
from typing import Optional

import httpx
from fastapi import FastAPI, HTTPException, Query
from fastapi.middleware.cors import CORSMiddleware
from pydantic import BaseModel

app = FastAPI(title="My Study Space API", version="1.0.0")

# Cho phép Frontend chạy ở localhost:5500 hoặc 127.0.0.1:5500 gọi API
app.add_middleware(
    CORSMiddleware,
    allow_origins=[
        "http://localhost:5500",
        "http://127.0.0.1:5500",
        "https://minhvu-nguyn.github.io",
    ],
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)


class TodoCreate(BaseModel):
    text: str
    tag: str = "Mới thêm"
    done: bool = False
    id: Optional[int] = None


class TodoUpdate(BaseModel):
    done: bool


TODOS_FILE = Path(__file__).resolve().parent / "todos.json"

DEFAULT_TODOS: list[dict] = [
    {
        "id": 1,
        "text": "Khởi động backend FastAPI (Chặng 3)",
        "tag": "Backend",
        "done": True,
    },
    {
        "id": 2,
        "text": "Kết nối Frontend với /api/todos và /api/weather",
        "tag": "API",
        "done": False,
    },
]


def save_todos(todos: list[dict]) -> None:
    TODOS_FILE.write_text(
        json.dumps(todos, ensure_ascii=False, indent=2),
        encoding="utf-8",
    )


def load_todos() -> list[dict]:
    if TODOS_FILE.exists():
        try:
            data = json.loads(TODOS_FILE.read_text(encoding="utf-8"))
            if isinstance(data, list):
                return data
        except (json.JSONDecodeError, OSError):
            pass

    initial_todos = [dict(item) for item in DEFAULT_TODOS]
    save_todos(initial_todos)
    return initial_todos

WEATHER_CODE_LABELS: dict[int, str] = {
    0: "Trời quang",
    1: "Ít mây",
    2: "Có mây rải rác",
    3: "Nhiều mây",
    45: "Có sương mù",
    48: "Sương mù dày",
    51: "Mưa phùn nhẹ",
    53: "Mưa phùn vừa",
    55: "Mưa phùn dày",
    61: "Mưa nhẹ",
    63: "Mưa vừa",
    65: "Mưa to",
    80: "Mưa rào nhẹ",
    81: "Mưa rào vừa",
    82: "Mưa rào to",
    95: "Có dông",
}


@app.get("/api/todos")
def get_todos():
    return load_todos()


@app.post("/api/todos", status_code=201)
def create_todo(payload: TodoCreate):
    text = payload.text.strip()
    if not text:
        raise HTTPException(status_code=400, detail="Nội dung công việc không được để trống")

    todos = load_todos()
    new_id = payload.id if payload.id is not None else int(time.time() * 1000)
    todo_item = {
        "id": new_id,
        "text": text,
        "tag": payload.tag.strip() or "Mới thêm",
        "done": payload.done,
    }
    todos.append(todo_item)
    save_todos(todos)
    return todo_item


@app.patch("/api/todos/{todo_id}")
def update_todo(todo_id: int, payload: TodoUpdate):
    todos = load_todos()
    for todo in todos:
        if todo.get("id") == todo_id:
            todo["done"] = payload.done
            save_todos(todos)
            return todo
    raise HTTPException(status_code=404, detail="Không tìm thấy công việc")


@app.delete("/api/todos/{todo_id}")
def delete_todo(todo_id: int):
    todos = load_todos()
    remaining = [todo for todo in todos if todo.get("id") != todo_id]
    if len(remaining) == len(todos):
        raise HTTPException(status_code=404, detail="Không tìm thấy công việc")
    save_todos(remaining)
    return {"deleted": True, "id": todo_id}


# Cache thời tiết trong bộ nhớ để tránh bị Open-Meteo giới hạn (429)
WEATHER_CACHE_TTL = 15 * 60  # giây
_weather_cache: dict[tuple[float, float], tuple[float, dict]] = {}


@app.get("/api/weather")
async def get_weather(
    lat: float = Query(default=21.0285, description="Vĩ độ (mặc định Hà Nội)"),
    lon: float = Query(default=105.8542, description="Kinh độ (mặc định Hà Nội)"),
):
    cache_key = (round(lat, 2), round(lon, 2))
    now = time.time()
    cached = _weather_cache.get(cache_key)
    if cached and now - cached[0] < WEATHER_CACHE_TTL:
        return cached[1]

    url = "https://api.open-meteo.com/v1/forecast"
    params = {
        "latitude": lat,
        "longitude": lon,
        "current": "temperature_2m,weather_code,wind_speed_10m",
        "timezone": "auto",
    }

    try:
        async with httpx.AsyncClient(timeout=10.0) as client:
            response = await client.get(url, params=params)
            response.raise_for_status()
            data = response.json()
    except httpx.HTTPError as exc:
        # Open-Meteo lỗi/429: dùng tạm dữ liệu cũ nếu có
        if cached:
            return cached[1]
        raise HTTPException(
            status_code=502,
            detail=f"Lỗi gọi Open-Meteo API: {exc}",
        ) from exc

    current = data.get("current") or {}
    units = data.get("current_units") or {}
    weather_code = current.get("weather_code")

    result = {
        "lat": lat,
        "lon": lon,
        "temperature": current.get("temperature_2m"),
        "unit": units.get("temperature_2m", "°C"),
        "wind_speed": current.get("wind_speed_10m"),
        "weather_code": weather_code,
        "description": WEATHER_CODE_LABELS.get(weather_code, "Thời tiết ổn định"),
        "updated_at": current.get("time"),
    }
    _weather_cache[cache_key] = (now, result)
    return result
