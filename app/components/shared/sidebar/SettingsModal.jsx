"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { useTheme } from "next-themes";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription, DialogFooter } from "@/components/ui/dialog";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Switch } from "@/components/ui/switch";
import { Label } from "@/components/ui/label";
import { User, Bell, Palette, Moon, Sun, Monitor, ShieldCheck, Mail, Smartphone } from "lucide-react";
import { cn } from "@/lib/utils";
import { toast } from "sonner";
import DeleteAccount from "./DeleteAccount";
import { authFetch } from "@/lib/auth-client";
import { disablePush, enablePush, pushEnabledHere, pushSupport } from "@/lib/push-client";

const LATE = "It can arrive up to 30 minutes late when PersonaAI is closed.";

export default function SettingsModal({ isOpen, onClose, tab = "appearance" }) {
    const { theme, setTheme } = useTheme();

    // null until loaded from the account
    const [settings, setSettings] = useState(null);
    const [username, setUsername] = useState("");
    const [hasPassword, setHasPassword] = useState(true);
    const [savingKey, setSavingKey] = useState(null);
    const pushProblem = isOpen ? pushSupport() : null;

    useEffect(() => {
        if (!isOpen) return;
        authFetch("/api/settings")
            .then((res) => (res.ok ? res.json() : Promise.reject(new Error())))
            .then((data) => {
                setSettings({ ...data.settings, push: data.settings.push && pushEnabledHere() });
                setUsername(data.username);
                setHasPassword(data.hasPassword);
            })
            .catch(() => toast.error("Your settings could not be loaded."));
    }, [isOpen]);

    // Each switch is saved at once. It only moves if the change was saved.
    const handleToggle = async (key) => {
        const value = !settings[key];
        setSavingKey(key);
        try {
            if (key === "push") {
                await (value ? enablePush() : disablePush());
            } else {
                const res = await authFetch("/api/settings", {
                    method: "PATCH",
                    headers: { "Content-Type": "application/json" },
                    body: JSON.stringify({ [key]: value }),
                });
                if (!res.ok) throw new Error((await res.json()).message);
            }
            setSettings((prev) => ({ ...prev, [key]: value }));
        } catch (error) {
            toast.error(error.message || "This setting could not be saved.");
        } finally {
            setSavingKey(null);
        }
    };

    const switchProps = (key) => ({
        checked: settings?.[key] ?? false,
        disabled: !settings || savingKey !== null,
        onCheckedChange: () => handleToggle(key),
    });

    return (
        <Dialog open={isOpen} onOpenChange={onClose}>
            <DialogContent className="sm:max-w-[600px] p-0 overflow-hidden dark:bg-persona-dark dark:border-white/10 dark:text-persona-cream shadow-2xl">

                {/* Header Area */}
                <div className="bg-gradient-to-r from-primary/10 to-transparent dark:from-primary/20 pt-6 px-6 pb-4 border-b border-border dark:border-white/10">
                    <DialogHeader>
                        <DialogTitle className="text-2xl font-bold flex items-center gap-2">
                            <ShieldCheck className="w-6 h-6 text-primary" />
                            Settings
                        </DialogTitle>
                        <DialogDescription className="text-muted-foreground dark:text-persona-cream/70">
                            Manage your account settings and preferences.
                        </DialogDescription>
                    </DialogHeader>
                </div>

                {/* Tabs Area */}
                <Tabs defaultValue={tab} className="w-full">
                    <div className="px-6 pt-4 border-b border-border dark:border-white/10">
                        <TabsList className="w-full grid grid-cols-3 bg-muted/50 dark:bg-black/20 p-1 rounded-lg">
                            <TabsTrigger value="appearance" className="flex items-center gap-2 rounded-md data-[state=active]:bg-background data-[state=active]:shadow-sm dark:data-[state=active]:bg-white/10">
                                <Palette className="w-4 h-4" /> Appearance
                            </TabsTrigger>
                            <TabsTrigger value="notifications" className="flex items-center gap-2 rounded-md data-[state=active]:bg-background data-[state=active]:shadow-sm dark:data-[state=active]:bg-white/10">
                                <Bell className="w-4 h-4" /> Notifications
                            </TabsTrigger>
                            <TabsTrigger value="privacy" className="flex items-center gap-2 rounded-md data-[state=active]:bg-background data-[state=active]:shadow-sm dark:data-[state=active]:bg-white/10">
                                <ShieldCheck className="w-4 h-4" /> Privacy
                            </TabsTrigger>
                        </TabsList>
                    </div>

                    <div className="p-6 h-[350px] overflow-y-auto no-scrollbar">
                        {/* APPEARANCE TAB */}
                        <TabsContent value="appearance" className="m-0 space-y-6">
                            <div>
                                <h3 className="text-lg font-semibold mb-4 text-foreground dark:text-white flex items-center gap-2">
                                    Theme Preferences
                                </h3>
                                <div className="grid grid-cols-3 gap-4">
                                    {/* Light Theme Option */}
                                    <button
                                        onClick={() => setTheme("light")}
                                        className={cn(
                                            "flex flex-col items-center justify-center p-4 border rounded-xl gap-3 transition-all cursor-pointer",
                                            theme === "light"
                                                ? "border-primary bg-primary/10 dark:bg-white/10 ring-2 ring-primary/20"
                                                : "border-border hover:border-primary/50 dark:border-white/10 hover:bg-black/5 dark:hover:bg-white/5"
                                        )}
                                    >
                                        <Sun className={cn("w-6 h-6", theme === "light" ? "text-primary dark:text-white" : "text-muted-foreground")} />
                                        <span className={cn("font-medium", theme === "light" ? "text-primary dark:text-white" : "text-muted-foreground")}>Light</span>
                                    </button>

                                    {/* Dark Theme Option */}
                                    <button
                                        onClick={() => setTheme("dark")}
                                        className={cn(
                                            "flex flex-col items-center justify-center p-4 border rounded-xl gap-3 transition-all cursor-pointer",
                                            theme === "dark"
                                                ? "border-primary bg-primary/10 dark:bg-white/10 ring-2 ring-primary/20"
                                                : "border-border hover:border-primary/50 dark:border-white/10 hover:bg-black/5 dark:hover:bg-white/5"
                                        )}
                                    >
                                        <Moon className={cn("w-6 h-6", theme === "dark" ? "text-primary dark:text-white" : "text-muted-foreground")} />
                                        <span className={cn("font-medium", theme === "dark" ? "text-primary dark:text-white" : "text-muted-foreground")}>Dark</span>
                                    </button>

                                    {/* System Theme Option */}
                                    <button
                                        onClick={() => setTheme("system")}
                                        className={cn(
                                            "flex flex-col items-center justify-center p-4 border rounded-xl gap-3 transition-all cursor-pointer",
                                            theme === "system"
                                                ? "border-primary bg-primary/10 dark:bg-white/10 ring-2 ring-primary/20"
                                                : "border-border hover:border-primary/50 dark:border-white/10 hover:bg-black/5 dark:hover:bg-white/5"
                                        )}
                                    >
                                        <Monitor className={cn("w-6 h-6", theme === "system" ? "text-primary dark:text-white" : "text-muted-foreground")} />
                                        <span className={cn("font-medium", theme === "system" ? "text-primary dark:text-white" : "text-muted-foreground")}>System</span>
                                    </button>
                                </div>
                            </div>
                            <Link href="/onboarding" onClick={onClose} className="flex items-center justify-between rounded-lg border p-4 dark:border-white/10 hover:border-primary/50">
                                <span>
                                    <span className="block font-medium text-foreground">Your plan</span>
                                    <span className="block text-sm text-muted-foreground">Change your goal, daily pace, coaching style and mentor.</span>
                                </span>
                                <span aria-hidden="true">→</span>
                            </Link>
                        </TabsContent>

                        {/* NOTIFICATIONS TAB */}
                        <TabsContent value="notifications" className="m-0 space-y-6">
                            <div>
                                <h3 className="text-lg font-semibold mb-4 text-foreground dark:text-white">Email Notifications</h3>
                                <div className="space-y-4">
                                    <div className="flex items-center justify-between rounded-lg border p-4 dark:border-white/10 bg-background/50 dark:bg-white/5">
                                        <div className="space-y-0.5">
                                            <Label className="text-base flex items-center gap-2">
                                                <Mail className="w-4 h-4 text-muted-foreground" /> Learning Reminders
                                            </Label>
                                            <p className="text-sm text-muted-foreground dark:text-persona-cream/60">
                                                Get due reminders and a daily summary by email. {LATE}
                                            </p>
                                        </div>
                                        <Switch {...switchProps("reminderEmails")} aria-label="Learning Reminders" />
                                    </div>

                                    <div className="flex items-center justify-between rounded-lg border p-4 dark:border-white/10 bg-background/50 dark:bg-white/5">
                                        <div className="space-y-0.5">
                                            <Label className="text-base flex items-center gap-2">
                                                <User className="w-4 h-4 text-muted-foreground" /> Account Activity
                                            </Label>
                                            <p className="text-sm text-muted-foreground dark:text-persona-cream/60">
                                                Get an email when your password or profile changes.
                                            </p>
                                        </div>
                                        <Switch {...switchProps("accountEmails")} aria-label="Account Activity" />
                                    </div>
                                </div>
                            </div>

                            <div>
                                <h3 className="text-lg font-semibold mb-4 text-foreground dark:text-white mt-6">Push Notifications</h3>
                                <div className="flex items-center justify-between rounded-lg border p-4 dark:border-white/10 bg-background/50 dark:bg-white/5">
                                    <div className="space-y-0.5">
                                        <Label className="text-base flex items-center gap-2">
                                            <Smartphone className="w-4 h-4 text-muted-foreground" /> Mobile Alerts
                                        </Label>
                                        <p className="text-sm text-muted-foreground dark:text-persona-cream/60">
                                            {pushProblem || `Get reminders on this device, even when PersonaAI is closed. ${LATE}`}
                                        </p>
                                    </div>
                                    <Switch {...switchProps("push")} {...(pushProblem && !settings?.push && { disabled: true })} aria-label="Mobile Alerts" />
                                </div>
                            </div>
                        </TabsContent>

                        {/* PRIVACY TAB */}
                        <TabsContent value="privacy" className="m-0 space-y-6">
                            <div>
                                <h3 className="text-lg font-semibold mb-4 text-foreground dark:text-white">Data & Privacy</h3>
                                <div className="space-y-4">
                                    <div className="flex items-center justify-between rounded-lg border p-4 dark:border-white/10 bg-background/50 dark:bg-white/5">
                                        <div className="space-y-0.5">
                                            <Label className="text-base">Public Profile</Label>
                                            <p className="text-sm text-muted-foreground dark:text-persona-cream/60">
                                                Anyone with the link can see your name, picture, streak and scores.
                                            </p>
                                            {settings?.publicProfile && (
                                                <Link href={`/u/${encodeURIComponent(username)}`} target="_blank" className="text-sm text-primary underline">
                                                    View your public page
                                                </Link>
                                            )}
                                        </div>
                                        <Switch {...switchProps("publicProfile")} aria-label="Public Profile" />
                                    </div>

                                    <div className="flex items-center justify-between rounded-lg border p-4 dark:border-white/10 bg-background/50 dark:bg-white/5">
                                        <div className="space-y-0.5">
                                            <Label className="text-base">Data Sharing (Analytics)</Label>
                                            <p className="text-sm text-muted-foreground dark:text-persona-cream/60">
                                                Count which sections you open. Your name and account are not stored.
                                            </p>
                                        </div>
                                        <Switch {...switchProps("analytics")} aria-label="Data Sharing" />
                                    </div>

                                    <DeleteAccount hasPassword={hasPassword} />
                                </div>
                            </div>
                        </TabsContent>
                    </div>
                </Tabs>

                {/* Footer Area */}
                <DialogFooter className="px-6 py-4 border-t border-border dark:border-white/10 bg-muted/50 dark:bg-black/20 flex sm:justify-between items-center">
                    <p className="text-xs text-muted-foreground hidden sm:block">
                        Changes are saved automatically.
                    </p>
                    <button
                        onClick={onClose}
                        className="w-full sm:w-auto px-6 py-2.5 rounded-lg bg-primary-strong hover:bg-primary-strong/90 text-white font-medium transition-all shadow-md active:scale-95 cursor-pointer"
                    >
                        Done
                    </button>
                </DialogFooter>

            </DialogContent>
        </Dialog>
    );
}
