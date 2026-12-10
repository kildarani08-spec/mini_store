import { useEffect, useState } from "react";
import { Link, useParams } from "react-router-dom";
import { apiRequest } from "../lib/api";
import { useLiveOrder } from "../lib/useLiveOrder";
import OrderDetailsView from "../components/OrderDetailsView";

export default function OrderDetailPage() {
    const params = useParams();
    const orderNumber = String(params.orderNumber);

    const [order, setOrder] = useState<any>(null);
    const [error, setError] = useState("");
    const [notFound, setNotFound] = useState(false);

    async function loadOrder() {
        try {
            const data = await apiRequest("/orders/" + orderNumber);
            setOrder(data);
            setError("");
        } catch (err: any) {
            if (err.status === 404) {
                setNotFound(true);
            } else {
                setError(err.message);
            }
        }
    }

    useEffect(function () {
        loadOrder();
    }, [orderNumber]);

    // Live: admin ships the order → this page updates without refresh
    let liveEnabled = false;
    if (order !== null) {
        liveEnabled = true;
    }
    useLiveOrder(orderNumber, null, liveEnabled, loadOrder);

    if (notFound) {
        return (
            <div className="empty-state">
                <div className="empty-icon">🔍</div>
                <h3>Order not found</h3>
                <p className="muted">We couldn't find order {orderNumber} in your account.</p>
                <Link to="/orders" className="button primary">Back to my orders</Link>
            </div>
        );
    }
    if (error !== "") {
        return (
            <div className="empty-state">
                <div className="empty-icon">⚠️</div>
                <h3>Couldn't load this order</h3>
                <p className="muted">{error}</p>
            </div>
        );
    }
    if (order === null) {
        return <div className="panel"><div className="skeleton skeleton-line" /><div className="skeleton skeleton-line short" /></div>;
    }

    return (
        <div className="orders-page">
            <Link to="/orders" className="back-link">← My orders</Link>
            <OrderDetailsView order={order} />
        </div>
    );
}