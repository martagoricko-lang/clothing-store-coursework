exports.up = function (knex) {
  return knex.schema.alterTable("customer", (table) => {
    table.timestamp("deleted_at").nullable();
  });
};

exports.down = function (knex) {
  return knex.schema.alterTable("customer", (table) => {
    table.dropColumn("deleted_at");
  });
};