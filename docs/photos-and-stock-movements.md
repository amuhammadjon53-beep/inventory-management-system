# Product photos, stock movements and delete/undo

Branch: `feature/photos-and-stock-movements`

## What was added

| Feature | Backend | Frontend |
|---|---|---|
| Delete + Undo | `DELETE /api/products/:id` (soft delete), `POST /api/products/:id/restore` | The existing Delete button and Undo toast now work |
| Product photos | `ProductImage` model, `GET/PUT/DELETE /api/products/:id/image` | Photo picker in Add/Edit, thumbnail in the table, big photo in details |
| Stock in / out / adjust | `StockMovement` model, `POST /api/products/:id/stock` | Green/orange buttons on each row and in details, "Record stock movement" form |
| Movement history | `GET /api/products/:id/movements`, `GET /api/movements` | History in product details, new **Stock activity** page with filter, search and CSV export |
| SKU + description | New optional `sku` and `description` fields on `Product` | New form fields, SKU under the name, searchable |
| Filters | – | Category filter and stock-level filter on the Inventory page |
| Audit fields | `createdBy`, `updatedBy`, `deletedAt` on `Product` | – |

## Bugs fixed

- **Delete / Undo did nothing.** The frontend already called `DELETE` and `/restore`, but the backend had no such routes.
- **Register password rule mismatch.** The page said "at least 8 characters" but the `User` model needs **12**. The page now says and checks 12.
- **Prices were not formatted.** The API returns prices as text (`"1500.50"`), and `formatMoney()` called `toLocaleString` on that string, so it did nothing. It now converts to a number first.
- **Only `/api/products` requests got the token.** `request()` now adds it to every `/api/...` call except `/api/auth/...`.

## How photos work

1. The user picks a JPG, PNG or WebP (up to 15 MB).
2. The browser shrinks it with a `<canvas>`:
   - **full photo:** max 1200 px, JPEG, kept under ~1.8 MB
   - **thumbnail:** 160×160 centre crop, JPEG (~3–8 KB)
3. The product is saved first. Then the photo goes to `PUT /api/products/:id/image` as JSON:

```json
{ "image": "data:image/jpeg;base64,...", "thumbnail": "data:image/jpeg;base64,..." }
```

4. The backend checks the type, the size (image ≤ 2 MB, thumbnail ≤ 50 KB) and the file's first bytes (so a fake "image" is rejected).
5. The **full photo** goes into the `productimages` collection. The **thumbnail** is stored on the product, so the product list stays fast and still shows pictures.

No new npm packages are needed. Photos live in MongoDB, so they work the same on a laptop or on Atlas.

`express.json()` limit was raised to **4 MB** in `server.js` for this.

## Stock movement rules

| Type | Meaning | Rule |
|---|---|---|
| `IN` | Stock received | quantity > 0; adds to stock |
| `OUT` | Stock removed | quantity > 0; **cannot go below 0** (atomic check in MongoDB) |
| `ADJUST` | Set to the counted amount | quantity ≥ 0; sets the stock to that number |

Example request:

```json
POST /api/products/<id>/stock
{ "type": "OUT", "quantity": 4, "reason": "Sold", "note": "Invoice 12" }
```

Response `data`:

```json
{
  "product": { "id": "...", "name": "Tissue", "quantity": 6, "...": "..." },
  "movement": { "id": "...", "type": "OUT", "quantity": 4, "quantityBefore": 10, "quantityAfter": 6, "reason": "Sold", "note": "Invoice 12", "user": "...", "createdAt": "..." }
}
```

These are logged automatically:
- creating a product with quantity > 0 → `IN` "Initial stock"
- changing the quantity in the Edit form → `ADJUST` "Edited in product form"

## Data model (new and changed)

```mermaid
erDiagram
    USERS ||--o{ PRODUCTS : "createdBy / updatedBy"
    PRODUCTS ||--o| PRODUCTIMAGES : "has photo"
    PRODUCTS ||--o{ STOCKMOVEMENTS : "history"
    USERS ||--o{ STOCKMOVEMENTS : "recorded by"
    PRODUCTS {
        ObjectId _id PK
        String name
        String category
        Decimal128 price
        Number quantity
        Number lowStock
        String sku
        String description
        String thumbnail
        Boolean hasImage
        ObjectId createdBy FK
        ObjectId updatedBy FK
        Date deletedAt
    }
    PRODUCTIMAGES {
        ObjectId _id PK
        ObjectId product FK "unique"
        String contentType
        Buffer data
        Number size
    }
    STOCKMOVEMENTS {
        ObjectId _id PK
        ObjectId product FK
        String productName
        String type "IN | OUT | ADJUST"
        Number quantity
        Number quantityBefore
        Number quantityAfter
        String reason
        String note
        ObjectId user FK
        Date createdAt
    }
```

Existing products keep working: the new fields are optional, and `deletedAt` missing counts as "not deleted".

## Tests

`backend/tests/features.integration.test.js` covers every new endpoint. Like the other live tests, it runs only with the isolated test database:

```sh
cd backend
TEST_MONGODB_URI="mongodb://127.0.0.1:27017/inventory_management_test" npm test
```

Without `TEST_MONGODB_URI` it is skipped.

---

# Redesign (branch `feature/redesign`)

Built on top of `feature/photos-and-stock-movements`.

## Frontend
- **New look:** dark "glass" design (frosted cards, purple → cyan gradients, animated background). Light mode is in Settings and on the sun/moon button in the top bar.
- **Animations:** page entrance, staggered rows and cards, counting numbers, growing charts, toasts with a timer bar, a ringing bell. They can be turned off in Settings and respect the system "reduce motion" option.
- **Dashboard:** stats, a stock in/out chart for the last 7 days, a stock health ring, "needs attention" and "recent activity" lists, and value by category.
- **Notification bell:** shows low and out-of-stock items, and the badge counts new alerts. It remembers what you've already seen (`localStorage` key `stockwiseSeenAlerts`).
- **Inventory:** table or photo-grid view, a "Low + out" filter, sort by total value, and a quantity bar.
- **Profile page:** edit name and email, change password with a strength meter.
- Registering now logs you straight in, because the backend already returns a token.
- You can drag and drop photos onto the photo box.

## Backend
| Method | Endpoint | Body |
|---|---|---|
| GET | `/api/auth/me` | – |
| PUT | `/api/auth/me` | `{ "name": "...", "email": "..." }` |
| PUT | `/api/auth/password` | `{ "currentPassword": "...", "newPassword": "..." }` |

All three need the token. Profile writes go through `user.save()`, because the `User` model blocks `updateOne` and similar calls. The new password must follow the same 12-character rule.
