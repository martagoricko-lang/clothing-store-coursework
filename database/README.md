# Database schema

The schema.sql file contains the initial PostgreSQL database structure.

It includes:
- Custom ENUM types
- Tables and columns
- Primary keys
- Foreign keys
- Unique constraints
- Check constraints

The schema does not contain application data.

## Initialization

Create an empty PostgreSQL database first, then execute schema.sql against it.

After initialization, configure the backend environment variables and run:

npx knex migrate:latest

Do not execute the initial schema over an existing database.
