"use client";

import { useEffect } from "react";
import { useRouter } from "next/navigation";
import { useAuth } from "@/components/AuthContext";

/**
 * Sends already-authenticated members straight to Chats (/messages)
 * instead of showing the Sign In / Join landing screen on every app reopen.
 */
export function RedirectIfAuthenticated() {
  const router = useRouter();
  const { user } = useAuth();

  useEffect(() => {
    if (user) {
      router.replace("/messages");
    }
  }, [user, router]);

  return null;
}
