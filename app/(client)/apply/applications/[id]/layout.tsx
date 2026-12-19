import type { Metadata } from "next";
import type { FC, ReactNode } from "react";
import { privateApplicationRobots } from "@/lib/applications/private-application-robots";

export const metadata: Metadata = {
  robots: privateApplicationRobots,
};

interface IApplyApplicationLayoutProps {
  children: ReactNode;
}

const ApplyApplicationLayout: FC<IApplyApplicationLayoutProps> = ({ children }) => children;

export default ApplyApplicationLayout;
