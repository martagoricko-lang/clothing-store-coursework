require("dotenv").config();

const knex = require("knex");

const isTest = process.env.NODE_ENV === "test";

const db = knex({
  client: "pg",
  connection: {
    host: process.env.DB_HOST,
    port: Number(process.env.DB_PORT),
    user: process.env.DB_USER,
    password: process.env.DB_PASSWORD,
    database: isTest
      ? process.env.DB_TEST_NAME
      : process.env.DB_NAME,
  },
  pool: {
    min: 0,
    max: 10,
  },
});

module.exports = db;
