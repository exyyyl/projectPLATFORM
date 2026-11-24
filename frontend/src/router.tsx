import { createBrowserRouter } from "react-router-dom";

import { RequireSession } from "@/components/layout/require-session";
import { RootLayout } from "@/components/layout/root-layout";
import { DashboardPage } from "@/pages/dashboard";
import { NotFoundPage } from "@/pages/not-found";

export const router = createBrowserRouter([
  {
    element: <RootLayout />,
    children: [
      { path: "*", element: <NotFoundPage /> },
      {
        path: "demo",
        lazy: async () => {
          const { default: Component } = await import("@/pages/demo");
          return { Component };
        },
      },
      {
        element: <RequireSession />,
        children: [
          { index: true, element: <DashboardPage /> },
          { path: "courses", lazy: async () => ({ Component: (await import("@/pages/courses")).default }) },
          { path: "courses/:courseId", lazy: async () => ({ Component: (await import("@/pages/course-detail")).default }) },
          { path: "courses/:courseId/assignments/:assignmentId", lazy: async () => ({ Component: (await import("@/pages/assignment-detail")).default }) },
          { path: "news", lazy: async () => ({ Component: (await import("@/pages/news")).default }) },
          { path: "news/:newsId", lazy: async () => ({ Component: (await import("@/pages/news-detail")).default }) },
          { path: "notifications", lazy: async () => ({ Component: (await import("@/pages/notifications")).default }) },
          { path: "profile", lazy: async () => ({ Component: (await import("@/pages/profile")).default }) },
        ],
      },
      {
        path: "login",
        lazy: async () => {
          const { default: Component } = await import("@/pages/login-page");
          return { Component };
        },
      },
    ],
  },
]);
