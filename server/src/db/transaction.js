const pool = require("./pool");

async function withTransaction(operation) {
  const client = await pool.connect();
  try {
    await client.beginTransaction();
    const result = await operation(client);
    await client.commit();
    return result;
  } catch (error) {
    await client.rollback();
    throw error;
  } finally {
    client.release();
  }
}

module.exports = { withTransaction };
