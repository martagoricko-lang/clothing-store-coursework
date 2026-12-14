require("dotenv").config();

const config = {
  client: "pg",
  connection: {
    host: process.env.DB_HOST,
    port: Number(process.env.DB_PORT),
    user: process.env.DB_USER,
    password: process.env.DB_PASSWORD,
    database:
      process.env.NODE_ENV === "test"
        ? process.env.DB_TEST_NAME
        : process.env.DB_NAME,
  },
  migrations: {
    directory: "./migrations",
    tableName: "knex_migrations",
  },
};

module.exports = {
  development: config,
  test: config,
};