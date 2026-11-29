# Businesses, teams and roles (Phase 1)

Branch: `feature/businesses`

## Why
Before this, all products were shared by **every** logged-in user. Now each **business** has its own products, photos, stock history and reports, and only its members can see them.

## How it works
- A user can **create** businesses (they become the **owner**) or **join** one through an invitation.
- Every request for inventory data sends the header `X-Business-Id: <business id>`.
- `middleware/businessMiddleware.js` checks that the user is a member of that business, then sets `req.businessId` and `req.role`.
- **Every** product and movement query filters by `req.businessId`, so another business's ids return **404** even if someone knows them.

## Roles
| | staff | manager | admin | owner |
|---|:-:|:-:|:-:|:-:|
| See products, dashboard, history, reports | ✅ | ✅ | ✅ | ✅ |
| Stock in / stock out | ✅ | ✅ | ✅ | ✅ |
| Add / edit / delete products, photos, adjust stock | | ✅ | ✅ | ✅ |
| Invite people, change roles, remove people (below own role), edit business settings | | | ✅ | ✅ |
| Hand over ownership, delete the business | | | | ✅ |

The owner cannot leave the business. They must hand over ownership first, or delete the business.

## New endpoints (all need the login token)
| Method | Endpoint | Who |
|---|---|---|
| GET | `/api/businesses` | my businesses + my role |
| POST | `/api/businesses` `{ name, currency }` | anyone (becomes owner) |
| GET / PUT | `/api/businesses/:id` `{ name, currency }` | member / admin+ |
| DELETE | `/api/businesses/:id` `{ confirmName }` | owner |
| POST | `/api/businesses/:id/leave` | non-owners |
| GET | `/api/businesses/:id/members` | members |
| PUT | `/api/businesses/:id/members/:memberId` `{ role }` | admin+ (only people below them; owner can give `owner` = hand over) |
| DELETE | `/api/businesses/:id/members/:memberId` | admin+ (only people below them) |
| GET / POST | `/api/businesses/:id/invitations` `{ email, role }` | admin+ |
| DELETE | `/api/businesses/:id/invitations/:invitationId` | admin+ |
| GET | `/api/invitations/mine` | the invited person |
| POST | `/api/invitations/:id/accept` / `decline` | the invited person (email must match) |

The product and movement endpoints are unchanged, but they now **need** `X-Business-Id`.

Currencies: KZT, TJS, UZS, KGS, RUB, USD, EUR.

## Moving your existing products (run once)
Products created before this change have no business, so they are hidden. To move them into your business:

```sh
cd backend
node -r dotenv/config scripts/migrate-to-businesses.js your@email.com "Your Business Name"
```
- The email must be an existing account. That person becomes the owner.
- If they already own a business, that one is used.
- It is safe to run more than once.

## Frontend
- **Business switcher** at the top of the sidebar (switch, create, join).
- **Get started** page when you have no business yet: create one, or accept an invitation.
- **Team** page: members, role dropdowns, remove, invite by email, pending invitations, role guide, business settings, leave / delete.
- **Invitations** page with a badge in the sidebar.
- Buttons a role cannot use are hidden. The server checks again anyway.
- Prices use the business currency.

## Tests
`backend/tests/businesses.integration.test.js` covers isolation between businesses, the header check, every role rule, invitations, ownership hand-over, removal and deletion. `features.integration.test.js` now creates a business first.
