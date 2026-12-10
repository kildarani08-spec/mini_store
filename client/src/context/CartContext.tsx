import { createContext, useContext, useEffect, useState } from "react";
import type { ReactNode } from "react";
import { apiRequest } from "../lib/api";

type CartContextValue = {
  cart: any;
  itemCount: number;
  refreshCart: () => Promise<void>;
};

const CartContext = createContext<CartContextValue | null>(null);

export function CartProvider(props: { children: ReactNode }) {
  const [cart, setCart] = useState<any>(null);

    async function refreshCart() {
    try {
      const data = await apiRequest("/cart");
      // Some routes reply { cart: {...} }, others reply with the cart itself
      if (data !== null && data.cart !== undefined) {
        setCart(data.cart);
      } else {
        setCart(data);
      }
    } catch (error) {
      setCart(null);
    }
  }
  useEffect(function () {
    refreshCart();
  }, []);

  let itemCount = 0;
  if (cart !== null && cart !== undefined) {
    itemCount = cart.itemCount;
  }

  return (
    <CartContext.Provider value={{ cart: cart, itemCount: itemCount, refreshCart: refreshCart }}>
      {props.children}
    </CartContext.Provider>
  );
}

export function useCart() {
  const value = useContext(CartContext);
  if (value === null) {
    throw new Error("useCart must be used inside CartProvider");
  }
  return value;
}