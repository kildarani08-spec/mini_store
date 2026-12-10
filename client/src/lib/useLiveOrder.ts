import { useEffect, useRef } from "react";
import { getSocket } from "./socket";

// Calls onUpdate() whenever the server says this order's status changed
export function useLiveOrder(orderNumber: string, email: string | null, enabled: boolean, onUpdate: () => void) {
    // Keep the latest callback without re-subscribing every render
    const callbackRef = useRef(onUpdate);
    callbackRef.current = onUpdate;

    useEffect(function () {
        if (enabled === false || orderNumber === "") {
            return;
        }

        const socket = getSocket();
        socket.emit("order:subscribe", { orderNumber: orderNumber, email: email }, function () {
            // ack not needed; we reload over HTTP
        });

        function onStatus(event: any) {
            if (event.orderNumber === orderNumber) {
                callbackRef.current();
            }
        }
        socket.on("order:status", onStatus);

        return function () {
            socket.off("order:status", onStatus);
            socket.emit("order:unsubscribe", { orderNumber: orderNumber });
        };
    }, [orderNumber, email, enabled]);
}