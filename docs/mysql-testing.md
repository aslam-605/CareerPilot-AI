# Isolated Django tests with MySQL

The normal Django settings continue to use the `careerpilot_ai` MySQL database.
Do not run tests with those settings if the configured application account
cannot create Django's default test database.

## Routine isolated test suite

The repository includes `config.test_settings`, which uses an in-memory SQLite
database for application tests. It does not change the normal database
configuration and does not read or write `careerpilot_ai`:

```powershell
Set-Location backend
.\.venv\Scripts\python.exe manage.py test --settings=config.test_settings
```

This is suitable for routine application regression tests. It does not verify
MySQL-specific behavior, so use the MySQL test configuration below for database
backend verification.

## Dedicated MySQL test database

The MySQL test settings require a separate account and database. They refuse to
start if the test account is absent, is the same as the application account, or
if the test database name matches the application database. The test account
credentials belong in the local `.env` only; do not commit them.

The currently inspected application schema uses `utf8mb4` and
`utf8mb4_0900_ai_ci`. Have an authorized MySQL administrator confirm the test
account does not already exist, then provision the isolated schema and account
(replace the password placeholder locally):

```sql
CREATE DATABASE `careerpilot_ai_test`
  CHARACTER SET utf8mb4
  COLLATE utf8mb4_0900_ai_ci;

CREATE USER 'careerpilot_test'@'localhost'
  IDENTIFIED BY 'REPLACE_WITH_A_UNIQUE_STRONG_PASSWORD';

GRANT SELECT, INSERT, UPDATE, DELETE, CREATE, ALTER, DROP, INDEX, REFERENCES
  ON `careerpilot_ai_test`.*
  TO 'careerpilot_test'@'localhost';
```

These grants are scoped to `careerpilot_ai_test`; no global `ON *.*` privileges
are issued, and the test account has no grants on `careerpilot_ai`. The schema
must be pre-created by the administrator.

Set `MYSQL_TEST_DATABASE`, `MYSQL_TEST_USER`, and `MYSQL_TEST_PASSWORD` in the
local `.env`, then run tests with `--keepdb`:

```powershell
Set-Location backend
.\.venv\Scripts\python.exe manage.py test --settings=config.mysql_test_settings --keepdb
```

`--keepdb` is required with this restricted test account. It reuses the
pre-created test schema and prevents Django from dropping it during teardown.
The test runner still applies migrations and resets test data within that
dedicated database. Never point `MYSQL_TEST_DATABASE` at the application
database.
