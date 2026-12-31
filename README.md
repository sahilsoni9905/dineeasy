# Restaurant SaaS

Plan: [PLAN.md](PLAN.md) · Progress: [progress.md](progress.md) · Design: [docs/DESIGN.md](docs/DESIGN.md) · API: [docs/API.md](docs/API.md)

## Run it (Windows)

Start Docker Desktop first.

```powershell
# 1. Database (port 27018)
docker compose up -d

# 2. Backend (port 8010), in its own terminal
cd backend
python -m venv .venv                                  # first time only
.\.venv\Scripts\python -m pip install -r requirements.txt   # first time only
.\.venv\Scripts\python -m uvicorn app.main:app --reload --reload-dir app --port 8010

# 3. Website (port 5173), in another terminal
cd frontend
npm install                                           # first time only
npm run dev
```

Open http://localhost:5173

To try it on your phone (same Wi-Fi), run `npm run dev -- --host` and open the "Network" address it prints.

## Accounts

There is no sign-up. In the `backend` folder:

```powershell
.\.venv\Scripts\python -m app.cli create-admin   # your own Super Admin account
.\.venv\Scripts\python -m app.cli seed-demo      # demo admin, owner and waiter; prints new temporary passwords
```

## Test

```powershell
cd backend;  .\.venv\Scripts\python -m pytest
cd frontend; npm test; npm run build
```
