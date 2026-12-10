import { useRef, useState } from "react";
import { Link } from "react-router-dom";
import { apiRequest } from "../lib/api";
import { useAuth } from "../context/AuthContext";
import { useLiveOrder } from "../lib/useLiveOrder";
import OrderDetailsView from "../components/OrderDetailsView";

const ORDER_PATTERN = /^MS-[A-Z0-9]{8}$/;
const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;

function validate(field: string, value: string) {
    if (field === "orderNumber") {
        if (value === "") {
            return "Enter your order number";
        }
        if (ORDER_PATTERN.test(value) === false) {
            return "Order number looks like MS-AB12CD34";
        }
    }
    if (field === "email") {
        if (value === "") {
            return "Enter the email you used for the order";
        }
        if (EMAIL_PATTERN.test(value) === false) {
            return "Enter a valid email";
        }
    }
    return "";
}

export default function TrackOrderPage() {
    const auth = useAuth();

    // Prefill email from the last guest checkout (if any)
    let savedEmail = sessionStorage.getItem("lastOrderEmail");
    if (savedEmail === null) {
        savedEmail = "";
    }

    const [orderNumber, setOrderNumber] = useState("");
    const [email, setEmail] = useState(savedEmail);
    const [errors, setErrors] = useState<Record<string, string>>({});
    const [touched, setTouched] = useState<Record<string, boolean>>({});
    const [formError, setFormError] = useState("");
    const [submitting, setSubmitting] = useState(false);
    const [order, setOrder] = useState<any>(null);
    const [trackedEmail, setTrackedEmail] = useState("");

    const orderInputRef = useRef<HTMLInputElement>(null);
    const emailInputRef = useRef<HTMLInputElement>(null);

    function setFieldError(field: string, message: string) {
        const copy: Record<string, string> = {};
        const keys = Object.keys(errors);
        for (let i = 0; i < keys.length; i++) {
            copy[keys[i]] = errors[keys[i]];
        }
        copy[field] = message;
        setErrors(copy);
    }

    function handleBlur(field: string, value: string) {
        const copy: Record<string, boolean> = {};
        const keys = Object.keys(touched);
        for (let i = 0; i < keys.length; i++) {
            copy[keys[i]] = touched[keys[i]];
        }
        copy[field] = true;
        setTouched(copy);
        setFieldError(field, validate(field, value));
    }

    function handleOrderChange(value: string) {
        const upper = value.toUpperCase().trim();
        setOrderNumber(upper);
        if (touched.orderNumber === true) {
            setFieldError("orderNumber", validate("orderNumber", upper));
        }
    }

    function handleEmailChange(value: string) {
        setEmail(value);
        if (touched.email === true) {
            setFieldError("email", validate("email", value.trim()));
        }
    }

    async function fetchTracked(number: string, mail: string) {
        const data = await apiRequest("/orders/track", {
            method: "POST",
            body: { orderNumber: number, email: mail }
        });
        setOrder(data);
    }

    async function handleSubmit(event: React.FormEvent) {
        event.preventDefault();
        setFormError("");

        const cleanEmail = email.trim().toLowerCase();
        const orderError = validate("orderNumber", orderNumber);
        const emailError = validate("email", cleanEmail);
        setErrors({ orderNumber: orderError, email: emailError });
        setTouched({ orderNumber: true, email: true });

        // Focus the first wrong field
        if (orderError !== "") {
            if (orderInputRef.current !== null) {
                orderInputRef.current.focus();
            }
            return;
        }
        if (emailError !== "") {
            if (emailInputRef.current !== null) {
                emailInputRef.current.focus();
            }
            return;
        }

        setSubmitting(true);
        try {
            await fetchTracked(orderNumber, cleanEmail);
            setTrackedEmail(cleanEmail);
        } catch (err: any) {
            if (err.status === 404) {
                setFormError("We couldn't find an order with this order number and email. Please check both.");
            } else if (err.status === 429) {
                setFormError("Too many attempts. Please try again in a few minutes.");
            } else if (err.status === 400) {
                setFormError(err.message);
            } else {
                setFormError("Something went wrong. Please try again.");
            }
        } finally {
            setSubmitting(false);
        }
    }

    function trackAnother() {
        setOrder(null);
        setOrderNumber("");
        setTrackedEmail("");
        setErrors({});
        setTouched({});
    }

    // Live updates for the tracked order (guest → server checks email)
    let liveEnabled = false;
    let liveNumber = "";
    if (order !== null) {
        liveEnabled = true;
        liveNumber = order.orderNumber;
    }
    useLiveOrder(liveNumber, trackedEmail, liveEnabled, function () {
        fetchTracked(liveNumber, trackedEmail).catch(function () {
            // keep showing the last known status
        });
    });

    // ---------- Result ----------
    if (order !== null) {
        return (
            <div className="orders-page">
                <button type="button" className="back-link link-button" onClick={trackAnother}>← Track another order</button>
                <OrderDetailsView order={order} />
            </div>
        );
    }

    // ---------- Form ----------
    let orderClass = "";
    if (touched.orderNumber === true && errors.orderNumber !== undefined && errors.orderNumber !== "") {
        orderClass = "invalid";
    }
    let emailClass = "";
    if (touched.email === true && errors.email !== undefined && errors.email !== "") {
        emailClass = "invalid";
    }

    return (
        <div className="track-page">
            <div className="panel track-card">
                <h1>Track your order</h1>
                <p className="muted">Enter the order number from your confirmation email and the email you used at checkout.</p>

                <form onSubmit={handleSubmit} noValidate>
                    <div className="field">
                        <label htmlFor="orderNumber">Order number</label>
                        <input
                            id="orderNumber"
                            ref={orderInputRef}
                            className={orderClass}
                            value={orderNumber}
                            placeholder="MS-AB12CD34"
                            maxLength={11}
                            onChange={function (e) { handleOrderChange(e.target.value); }}
                            onBlur={function () { handleBlur("orderNumber", orderNumber); }}
                        />
                        {orderClass === "invalid" && <div className="field-error">{errors.orderNumber}</div>}
                    </div>

                    <div className="field">
                        <label htmlFor="trackEmail">Email</label>
                        <input
                            id="trackEmail"
                            type="email"
                            ref={emailInputRef}
                            className={emailClass}
                            value={email}
                            placeholder="you@example.com"
                            onChange={function (e) { handleEmailChange(e.target.value); }}
                            onBlur={function () { handleBlur("email", email.trim()); }}
                        />
                        {emailClass === "invalid" && <div className="field-error">{errors.email}</div>}
                    </div>

                    {formError !== "" && <div className="form-error">{formError}</div>}

                    <button type="submit" className="button primary wide" disabled={submitting}>
                        {submitting && "Finding your order…"}
                        {submitting === false && "Track order"}
                    </button>
                </form>

                {auth.user !== null && (
                    <p className="muted small-text track-hint">
                        You're logged in — see all your orders in <Link to="/orders">My orders</Link>.
                    </p>
                )}
            </div>
        </div>
    );
}