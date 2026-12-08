import "dotenv/config";
import mongoose from "mongoose";
import { Attempt } from "./models.js";
import { app } from "./app.js";

const port = Number(process.env.PORT || 4000);
const mongoUri = process.env.MONGODB_URI;

if (!mongoUri) throw new Error("MONGODB_URI must be configured");
if (!process.env.JWT_SECRET) throw new Error("JWT_SECRET must be configured");

await mongoose.connect(mongoUri);
await Attempt.init();
app.listen(port, () => console.log(`Quizroom API listening on http://localhost:${port}`));
