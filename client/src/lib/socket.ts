import { io } from "socket.io-client";
import type { Socket } from "socket.io-client";

// One shared connection for the whole site
let socket: Socket | null = null;

// Give the existing connection, or create it the first time
export function getSocket() {
  if (socket === null) {
    socket = io(import.meta.env.VITE_API_URL, { withCredentials: true });
  }
  return socket;
}

// Close the connection (used after login/logout so the next one sends the new cookie)
export function resetSocket() {
  if (socket !== null) {
    socket.disconnect();
    socket = null;
  }
}