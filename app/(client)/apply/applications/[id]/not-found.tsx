import type { Metadata } from "next";
import NotFoundPage from "@/app/not-found";
import { privateApplicationRobots } from "@/lib/applications/private-application-robots";

export const metadata: Metadata = {
  robots: privateApplicationRobots,
};

export default NotFoundPage;
