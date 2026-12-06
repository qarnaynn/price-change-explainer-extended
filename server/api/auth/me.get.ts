import { defineEventHandler } from "h3";
import { currentUser } from "../../utils/auth";

export default defineEventHandler((event) => ({ user: currentUser(event) }));
