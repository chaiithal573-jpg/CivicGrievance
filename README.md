# CivicGrievance

Public Grievance & Civic Issue Reporting System — Responsive Frontend Prototype (Shivamogga, Karnataka, India).

## Features Included
- **Landing / Role Selection (`index.html`)**: Separate entry points for Citizens and Authorised Municipal Staff.
- **Citizen Flow**:
  - Registration (`citizen-register.html`) with client-side field validation.
  - Login (`citizen-login.html`) with seeded demo citizen account (`ananya.rao@example.com` / `Citizen@123`).
  - Citizen Dashboard (`citizen-dashboard.html`) with KPI counts, search/filters, citizen-isolated complaint history, and in-app notifications.
  - Submit Complaint (`submit-complaint.html`) with 6 civic categories, local ward/office selector, photo upload/camera capture preview, Browser Geolocation GPS, interactive Leaflet + OpenStreetMap pin picker, and manual address fallback.
  - Complaint Detail & Tracking (`complaint-detail.html`) with unique reference ID (`SMG-2026-XXXX`), location map, and status update timeline.
- **Authority Flow**:
  - Authority Login (`authority-login.html`) with no public sign-up and seeded demo staff account (`officer@shivamogga.civic` / `Authority@123`).
  - Authority Dashboard (`authority-dashboard.html`) with summary totals, search/status/category filters, worker/team assignment, status update + notes modal, and interactive Leaflet map view with manual-address fallback list.

## Running Locally (Windows PowerShell)
```powershell
python -m http.server 8080 --bind 127.0.0.1
```
Then open `http://127.0.0.1:8080/index.html`.
