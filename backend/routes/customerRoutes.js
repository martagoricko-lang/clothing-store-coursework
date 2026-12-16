
const express = require("express");
const router = express.Router();

const customerController = require("../controllers/customerController");

router.delete("/:id", customerController.deleteCustomer);

module.exports = router;