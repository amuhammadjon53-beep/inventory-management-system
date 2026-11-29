# StockWise roadmap and status

Last updated: Phase 2.

## Done
| Phase | Branch | What |
|---|---|---|
| Photos & stock | `feature/photos-and-stock-movements` | Product photos, stock in / out / adjust with history, Activity page, delete + undo, SKU and description |
| Redesign | `feature/redesign` | Dark glass design, dashboard charts, low-stock bell, grid view, profile page |
| 1 | `feature/businesses` | Businesses with private data, roles (owner / admin / manager / staff), invitations, business switcher, currency |
| Location | `feature/product-location` | Optional product location (e.g. "Shelf A3"), with suggestions, a location filter, search, and location in the table, grid, details and CSV |
| 2 | `feature/security-deploy` | Login and reset rate limits, security headers and CSP, 7-day sessions that end on password change, forgot / reset password by email, website served by the backend (auto API address), health check, backup / restore scripts, `render.yaml` and `DEPLOY.md` |

## Next
### Phase 3: business features
- Sales and profit: selling records with price, cost vs revenue, profit reports, date-range filters
- Suppliers and purchase orders (order → receive = stock in)
- Barcode scanning with the phone camera (`BarcodeDetector` API, with manual input as a fallback)
- Multiple locations or warehouses inside one business, with stock per location and transfers

### Phase 4: ready to sell
- Russian and Kazakh translations (English is the default)
- Low-stock alerts by email and Telegram bot
- Plans and limits (e.g. Free: 1 business, 50 products, 2 members), with payment integration through a local provider
- Terms of Service and Privacy Policy drafts (need a lawyer's review), demo account with sample data

### Only the team can do
- Hosting, domain and email accounts (see `DEPLOY.md`)
- A contract with a payment provider
- An agreement within the team about ownership and money, and the university's rules if this is coursework
- A lawyer's review of the legal pages

## How things fit together (for new contributors)
- `backend/server.js`: Express app, security middleware, routes, serves `Frontend/`.
- Every inventory request needs `Authorization: Bearer <token>` and `X-Business-Id`. `middleware/businessMiddleware.js` checks membership, and every query filters by `req.businessId`.
- Roles are in `models/Membership.js` (`ROLE_RANK`) and checked with `requireRole("manager")` and similar.
- The frontend is one file, `Frontend/InventoryManagement.html` (HTML + CSS + JS). `request()` adds the token and business headers automatically.
- Tests are in `backend/tests/`. Database tests run only with `TEST_MONGODB_URI` pointing at `inventory_management_test`.
