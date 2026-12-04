# SWOT

Strengths and weaknesses are facts about our current system that can be checked in this repository.
Opportunities and threats are about the outside world.

| Strengths | Weaknesses |
| --- | --- |
| The database prevents double booking of a trainer, a hall and a member (3 exclusion constraints). | Payments are simulated; there is no real bank or card gateway. |
| One booking can reserve a hall and a free trainer together. | No two-factor sign-in; the team uses one shared admin login on the shared database. |
| Four role-based areas: member, trainer, receptionist, admin. | No load test (the 300-user target is not measured) and no tested backup restore. |
| Interface in Russian, Kazakh and English (993 keys each). | The member gets no confirmation email (only the trainer is emailed). |
| Waitlist, group sessions and membership freeze. | No consent text at sign-up; production hosting is not documented (only the database is on Azure). |
| Security basics: bcrypt, lockout per email and per IP, email verification, audit log. | Small fictional demo data; no front-end automated tests. |
| 221 automated backend tests; documented migrations and run steps. | |

| Opportunities | Threats |
| --- | --- |
| A real payment gateway used in Kazakhstan. | Larger platforms with mobile apps and many venues (for example 1Fit, Mindbody). |
| A mobile app, and QR check-in at a kiosk (our Task 5 hardware plan). | Members can switch to another gym or app easily. |
| More analytics for trainers and managers (reports already exist). | Personal-data rules; phishing and password guessing against accounts. |
| Integrations through the API (calendar, messaging apps). | Dependence on one cloud provider and one database. |
| A focus on small and mid-size gyms that want a Kazakh-language tool. | |
