# CivicGrievance

Public Grievance & Civic Issue Reporting System — Full-Stack Academic Prototype (Shivamogga, Karnataka, India).

## Tech Stack
- **Frontend**: HTML5, CSS3, vanilla JavaScript, Leaflet + OpenStreetMap tiles
- **Backend**: Python + Flask, Werkzeug password hashing & secure filename handling, Pillow image verification
- **Database**: SQLite (`instance/civic_grievance.db`), organized cleanly in `db.py` for future MySQL migration

## Setup & Run (Windows PowerShell)
```powershell
cd c:\publicGrivience
python -m pip install -r requirements.txt
python seed.py
python app.py
```
Then open **http://127.0.0.1:5000/index.html**.

### Optional Email Notifications
Copy `.env.example` values into environment variables (`SMTP_HOST`, `SMTP_PORT`, `SMTP_USER`, `SMTP_PASSWORD`, `SMTP_FROM`) before starting `python app.py`. When omitted, notifications remain strictly in-app.

### Demo Accounts (Seeded via `seed.py`)
- **Citizen**: `ananya.rao@example.com` / `Citizen@123`
- **Authority (Municipal Staff)**: `officer@shivamogga.civic` / `Authority@123`

### Run Automated Tests
```powershell
python -m unittest discover -s tests -v
```
