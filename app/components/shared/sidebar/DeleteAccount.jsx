"use client";

import { useState } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { authFetch, clearLocalData } from "@/lib/auth-client";
import { forgetThisBrowser } from "@/lib/push-client";

export default function DeleteAccount({ hasPassword }) {
    const [isOpen, setIsOpen] = useState(false);
    const [email, setEmail] = useState("");
    const [password, setPassword] = useState("");
    const [isDeleting, setIsDeleting] = useState(false);

    const handleSubmit = async (e) => {
        e.preventDefault();
        setIsDeleting(true);
        try {
            const res = await authFetch("/api/auth/account", {
                method: "DELETE",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify({ email, password }),
            });
            if (!res.ok) throw new Error((await res.json()).message);
        } catch (error) {
            toast.error(error.message || "Your account could not be deleted. Please try again.");
            setIsDeleting(false);
            return;
        }
        await forgetThisBrowser().catch(() => {});
        clearLocalData({ everything: true });
        window.location.href = "/";
    };

    return (
        <div className="rounded-lg border border-destructive/40 p-4 space-y-4">
            <div className="flex items-center justify-between gap-4">
                <div className="space-y-0.5">
                    <p className="text-base font-medium">Delete account</p>
                    <p className="text-sm text-muted-foreground dark:text-persona-cream/60">
                        Removes your account, scores, chats, notes and reminders for good.
                    </p>
                </div>
                {!isOpen && (
                    <Button variant="destructive" onClick={() => setIsOpen(true)}>Delete…</Button>
                )}
            </div>
            {isOpen && (
                <form onSubmit={handleSubmit} className="space-y-3">
                    <p className="text-sm font-medium text-destructive">This can&apos;t be undone.</p>
                    <div className="space-y-1.5">
                        <Label htmlFor="delete-email">Type your email to confirm</Label>
                        <Input id="delete-email" type="email" required autoComplete="off" value={email} onChange={(e) => setEmail(e.target.value)} />
                    </div>
                    {hasPassword && (
                        <div className="space-y-1.5">
                            <Label htmlFor="delete-password">Password</Label>
                            <Input id="delete-password" type="password" required autoComplete="current-password" value={password} onChange={(e) => setPassword(e.target.value)} />
                        </div>
                    )}
                    <div className="flex gap-2">
                        <Button type="submit" variant="destructive" disabled={isDeleting}>
                            {isDeleting ? "Deleting…" : "Delete my account"}
                        </Button>
                        <Button type="button" variant="outline" disabled={isDeleting} onClick={() => setIsOpen(false)}>Cancel</Button>
                    </div>
                </form>
            )}
        </div>
    );
}
