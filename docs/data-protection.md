# Data protection notes (PDPA)

Not legal advice. A starting point for the company's own review. Malaysia's PDPA 2010 applies to personal data used in commercial transactions.

## Personal data held

| Data | Whose | Why |
| --- | --- | --- |
| username, display name, optional email | suppliers' staff, company staff | sign-in and messages |
| password (bcrypt hash only) | all users | sign-in |
| IP address in the audit log / request log | all users | security |
| who submitted / approved what and when | all users | accountability |

Prices and supplier company data are business data, not personal data. No ID numbers, no payment data.

## Rules followed

- **Only what's needed.** No phone, address or ID fields.
- **Security.** Hashed passwords, role checks on every route, HTTPS when deployed (cookie `secure`), backups kept inside the company.
- **Retention.** Accounts disabled for more than 365 days have email cleared and the username replaced by a neutral name. Setting: `ANONYMISE_AFTER_DAYS`.
- **Audit log.** Keeps the username as it was at the time, on purpose: price decisions need a named person. This is the one place personal data stays; justify it in the company's notice.
- **Access.** Suppliers see only their own data. Only admin sees the user list and the audit log.
- **AI.** The AI provider gets product names, item names, supplier names, price changes and the reasons typed by suppliers. It does not get usernames, emails, passwords or IPs. Reasons are free text, so tell suppliers not to write personal data in them. Check the provider's data processing terms; keep the AI off (no key) if the company doesn't accept them.
- **Transfer abroad.** Using a cloud AI provider can send data outside Malaysia. Needs a line in the privacy notice.

## To do before real use (company side)

1. Privacy notice for suppliers' staff (what, why, who sees it, how long).
2. Decide the retention period for the audit log.
3. Name a person who answers access and correction requests.
