# StockWise — Inventory Management System

## Project Overview

StockWise is a full-stack web application designed to help small businesses manage products, monitor stock levels, and record inventory movements.

## Problem Statement

Small businesses may rely on manual records or spreadsheets to track their inventory. StockWise aims to make inventory management more organized and efficient.

## Target Users

- Small business owners
- Shop employees
- Inventory administrators

## Features

- User registration and login
- Inventory dashboard
- Add, view, update, and delete products (with undo)
- Product photos
- Search and filter products (name, SKU, location, category, stock level)
- Product location (shelf / warehouse) with suggestions and a location filter
- Track stock coming in and going out (stock in / out / adjust)
- Stock activity history with CSV export
- Low-stock alerts
- Reports with CSV export
- Protected features for authorized users
- Forgot / reset password by email, login rate limits, security headers
- One server for API + website, ready to deploy (see `DEPLOY.md`), backup and restore scripts
- Businesses with their own private inventory, team members, roles (owner / admin / manager / staff) and email invitations
- Live dashboard with 7-day stock chart, stock health ring and category values
- Low-stock notification bell
- Table or photo-grid inventory view
- Profile page (edit name / email, change password)
- Dark glass design with light mode and animations

## Technology Stack

- Frontend: HTML, CSS, JavaScript
- Backend: Node.js and Express
- Database: MongoDB (planned integration)
- Version control: Git and GitHub

## Team Members

1. Muhammad — Backend Developer
2. Abdullah — Database and Quality Lead
3. Khalid — Frontend Developer

## Project Structure

- `Frontend/` — Frontend application
- `backend/` — Backend API
- `docs/` — Project documentation

## Backend API

The backend provides HTTP endpoints for authentication, products, product photos and stock movements.

### Base URL

`http://localhost:3000`

### Available Endpoints

All product and movement endpoints need `Authorization: Bearer <token>` **and** `X-Business-Id: <business id>`. Businesses, teams and roles are explained in `docs/businesses-and-teams.md`.

| Method | Endpoint | Description |
|---|---|---|
| POST | `/api/auth/register` | Create an account (password 12–128 characters) |
| POST | `/api/auth/login` | Log in and receive a token (lasts 7 days, rate limited) |
| POST | `/api/auth/forgot-password` | Email a password reset link |
| POST | `/api/auth/reset-password` | Set a new password with the link's token |
| GET | `/api/health` | Server and database status |
| GET | `/api/auth/me` | Get your profile |
| PUT | `/api/auth/me` | Update your name / email |
| PUT | `/api/auth/password` | Change password (needs current password) |
| GET | `/api/products` | Retrieve all products (deleted ones hidden) |
| GET | `/api/products/:id` | Retrieve one product |
| POST | `/api/products` | Create a new product (logs "Initial stock") |
| PUT | `/api/products/:id` | Update a product (a quantity change is logged as ADJUST) |
| DELETE | `/api/products/:id` | Delete a product (soft delete, can be undone) |
| POST | `/api/products/:id/restore` | Undo a delete |
| GET | `/api/products/:id/image` | Get the full-size photo |
| PUT | `/api/products/:id/image` | Upload or replace the photo |
| DELETE | `/api/products/:id/image` | Remove the photo |
| POST | `/api/products/:id/stock` | Record stock IN / OUT / ADJUST |
| GET | `/api/products/:id/movements` | Stock history of one product |
| GET | `/api/movements?type=&limit=` | Recent stock movements for all products |

See `docs/photos-and-stock-movements.md` for request and response examples.

### Product JSON Structure

```json
{
  "id": "example-id",
  "name": "Laptop",
  "category": "Electronics",
  "price": "500.00",
  "quantity": 10,
  "lowStock": 5,
  "sku": "EL-001",
  "location": "Shelf A3",
  "description": "Optional notes",
  "hasImage": true,
  "thumbnail": "data:image/jpeg;base64,...",
  "createdAt": "2026-11-29T10:00:00.000Z",
  "updatedAt": "2026-11-29T10:00:00.000Z"
}
```

### Example POST Request

```json
{
  "name": "Mouse",
  "category": "General",
  "price": 25,
  "quantity": 15
}
```

The backend generates the product ID automatically.

### GET Response Format

```json
{
  "success": true,
  "message": "Products retrieved successfully",
  "data": []
}
```

## Running the Backend

### 1. Open the backend folder

```bash
cd backend
```

### 2. Install dependencies

```bash
npm install
```

### 3. Start the server

```bash
node server.js
```

The server will run at **http://localhost:3000**. Open that address in the browser to use the website.
(Opening `Frontend/InventoryManagement.html` directly also works and talks to `localhost:3000`.)

Copy `backend/.env.example` to `backend/.env` and fill it in first.

### 4. Test the API

Open this URL in your browser to retrieve products:

`http://localhost:3000/api/products`

To create a product, send a POST request to:

`http://localhost:3000/api/products`

Use JSON as the request body.

## Running the Frontend

1. Make sure the backend server is running.
2. Open the project's `Frontend` folder.
3. Open `InventoryManagement.html` in your web browser.
4. Open the Inventory page to retrieve products from the backend.
5. Add a product to test the POST request.

The frontend communicates with the backend using JavaScript `fetch()` requests.

## Development Status

- Express backend configured.
- GET products endpoint implemented
- MongoDB persistence and JWT authentication implemented.
- Full product CRUD with soft delete and undo.
- Product photos (resized in the browser, stored in MongoDB).
- Stock in / out / adjust with a full movement history and an Activity page.
- SKU and description fields; category and stock-level filters.
- Redesigned frontend (dark glass theme, animations, dashboard charts, notification bell, grid view, profile page).

See `docs/ROADMAP.md` for what is done and what comes next, and `DEPLOY.md` for putting the app online.
