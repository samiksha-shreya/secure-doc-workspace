import { randomBytes, scrypt } from "node:crypto";
import mongoose from "mongoose";

const SEED_PASSWORD = process.env.SEED_DEMO_PASSWORD || "datastride-demo-2026";
const SEED_USERS = [
  { _id: "alice", name: "Alice", username: "alice", color: "#9f3a1d", accountRole: "admin" },
  { _id: "bob", name: "Bob", username: "bob", color: "#1f5f8b", accountRole: "editor" },
  { _id: "charlie", name: "Charlie", username: "charlie", color: "#5b4a9c", accountRole: "editor" },
  { _id: "david", name: "David", username: "david", color: "#2f6b4a", accountRole: "viewer" },
];

function hashPassword(password) {
  const salt = randomBytes(16);
  return new Promise((resolve, reject) => {
    scrypt(password.normalize("NFKC"), salt, 32, (error, key) => {
      if (error) return reject(error);
      resolve(`${salt.toString("hex")}:${key.toString("hex")}`);
    });
  });
}

async function main() {
  const uri = process.env.MONGODB_URI;
  if (!uri) {
    console.error("MONGODB_URI must be set before running npm run seed.");
    process.exit(1);
  }
  const dbName = process.env.MONGODB_DB || "secure-doc-workspace";

  await mongoose.connect(uri, { dbName, serverSelectionTimeoutMS: 10_000 });
  try {
    const users = mongoose.connection.collection("users");
    await users.createIndex({ username: 1 }, { unique: true });

    let passwordHash = null;
    for (const user of SEED_USERS) {
      const existing = await users.findOne({ $or: [{ _id: user._id }, { username: user.username }] });
      if (existing) {
        console.log(`[seed] ${user.username} already exists (role=${existing.accountRole}); skipping.`);
        continue;
      }
      passwordHash ??= await hashPassword(SEED_PASSWORD);
      await users.insertOne({
        ...user,
        passwordHash,
        failedLogins: 0,
      });
      console.log(`[seed] Created ${user.username} (${user.accountRole}).`);
    }
  } finally {
    await mongoose.disconnect();
  }
}

main().catch((error) => {
  console.error("[seed] Failed:", error);
  process.exit(1);
});
