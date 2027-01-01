import { Role } from "@prisma/client";

/** Who is talking to the assistant. Always derived from the verified token, never from the request body or the model. */
export type TAiActor = { kind: "guest" } | { kind: "user"; id: string; role: Role };
