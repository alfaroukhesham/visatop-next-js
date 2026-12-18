"use client";

import { createContext, useCallback, useContext, useMemo, useState, type FC, type ReactNode } from "react";

interface IPaymentDisplayTotal {
  currency: string;
  text: string;
}

interface IPaymentDisplayCurrencyValue {
  currency: string | null;
  setCurrency: (currency: string | null) => void;
  /** The side summary's resolved Total, in `currency`. */
  total: IPaymentDisplayTotal | null;
  setTotal: (total: IPaymentDisplayTotal | null) => void;
}

const PaymentDisplayCurrencyContext = createContext<IPaymentDisplayCurrencyValue | null>(null);

const sameTotal = (current: IPaymentDisplayTotal | null, next: IPaymentDisplayTotal | null) =>
  current?.currency === next?.currency && current?.text === next?.text;

export const PaymentDisplayCurrencyProvider: FC<{ children: ReactNode }> = ({ children }) => {
  const [currency, setCurrency] = useState<string | null>(null);
  const [total, setTotalState] = useState<IPaymentDisplayTotal | null>(null);
  const setTotal = useCallback((next: IPaymentDisplayTotal | null) => {
    setTotalState((current) => (sameTotal(current, next) ? current : next));
  }, []);
  const value = useMemo(() => ({ currency, setCurrency, total, setTotal }), [currency, total, setTotal]);
  return (
    <PaymentDisplayCurrencyContext.Provider value={value}>{children}</PaymentDisplayCurrencyContext.Provider>
  );
};

export const usePaymentDisplayCurrency = (): IPaymentDisplayCurrencyValue | null =>
  useContext(PaymentDisplayCurrencyContext);
