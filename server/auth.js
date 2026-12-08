import bcrypt from "bcryptjs";
import jwt from "jsonwebtoken";
import { User } from "./models.js";

const tokenSecret = () => {
  const secret = process.env.JWT_SECRET;
  if (!secret) throw new Error("JWT_SECRET must be configured");
  return secret;
};

export function createToken(user) {
  return jwt.sign({ sub: user.id, role: user.role }, tokenSecret(), { expiresIn: "12h" });
}

export async function register({ name, email, password, role }) {
  const user = await User.create({
    name,
    email: email.toLowerCase(),
    password_hash: await bcrypt.hash(password, 10),
    role,
  });
  return user;
}

export async function authenticate(email, password) {
  const user = await User.findOne({ email: email.toLowerCase() });
  if (!user || !(await bcrypt.compare(password, user.password_hash))) return null;
  return user;
}

export function requireAuth(allowedRoles = []) {
  return async (req, res, next) => {
    try {
      const authorization = req.get("authorization");
      if (!authorization?.startsWith("Bearer ")) {
        return res.status(401).json({ error: "Sign in to continue." });
      }
      const payload = jwt.verify(authorization.slice(7), tokenSecret());
      const user = await User.findById(payload.sub);
      if (!user || user.role !== payload.role) {
        return res.status(401).json({ error: "Your session is no longer valid." });
      }
      if (allowedRoles.length && !allowedRoles.includes(user.role)) {
        return res.status(403).json({ error: "You don't have permission to do that." });
      }
      req.user = user;
      next();
    } catch (error) {
      if (error.name === "JsonWebTokenError" || error.name === "TokenExpiredError") {
        return res.status(401).json({ error: "Your session is invalid or has expired." });
      }
      next(error);
    }
  };
}

export function publicUser(user) {
  return { id: user.id, name: user.name, email: user.email, role: user.role };
}
