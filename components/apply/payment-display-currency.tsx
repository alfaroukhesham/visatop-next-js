"use client";

import { createContext, useContext, useMemo, useState, type FC, type ReactNode } from "react";

interface IPaymentDisplayCurrencyValue {
  currency: string | null;
  setCurrency: (currency: string | null) => void;
}

const PaymentDisplayCurrencyContext = createContext<IPaymentDisplayCurrencyValue | null>(null);

export const PaymentDisplayCurrencyProvider: FC<{ children: ReactNode }> = ({ children }) => {
  const [currency, setCurrency] = useState<string | null>(null);
  const value = useMemo(() => ({ currency, setCurrency }), [currency]);
  return (
    <PaymentDisplayCurrencyContext.Provider value={value}>{children}</PaymentDisplayCurrencyContext.Provider>
  );
};

export const usePaymentDisplayCurrency = (): IPaymentDisplayCurrencyValue | null =>
  useContext(PaymentDisplayCurrencyContext);
