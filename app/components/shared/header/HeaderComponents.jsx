'use client'

import {
    Select,
    SelectContent,
    SelectItem,
    SelectTrigger,
    SelectValue,
} from "@/components/ui/select";

import {
    DropdownMenu,
    DropdownMenuTrigger,
    DropdownMenuContent,
    DropdownMenuItem
} from "@/components/ui/dropdown-menu";
import { cn } from "@/lib/utils";
import { Bell, Sun, Moon, MonitorCog, X } from "lucide-react";
import { useTheme } from "next-themes";
import { useEffect, useRef, useState } from "react";
import { authFetch, isAuthenticated, clearAuth } from "@/lib/auth-client";
import { playBell, showPopup, whatIsNew } from "@/lib/bell";
import { pushEnabledHere } from "@/lib/push-client";
import { toast } from 'sonner';

export function DateFilter({ value, onValueChange }) {
    return (
        <div className='w-24 md:w-32 h-10 md:h-20 flex items-center justify-center rounded-lg'>
            <Select value={value} onValueChange={onValueChange} modal={false}>
                <SelectTrigger aria-label="Date range" className={cn(
                    "h-10 md:h-20 w-full bg-transparent text-foreground border-ring/5 py-2 border-2 cursor-pointer transition-all duration-200 ease-in-out",
                    "hover:border-ring hover:border-2"
                )}>
                    <SelectValue placeholder="Date Filter" />
                </SelectTrigger>
                <SelectContent>
                    <SelectItem value="today">Today</SelectItem>
                    <SelectItem value="last7">Last 7 Days</SelectItem>
                    <SelectItem value="last30">Last 30 Days</SelectItem>
                </SelectContent>
            </Select>
        </div>
    )
}

// The time of the newest notification this browser has rung for, shared by all its tabs
const ANNOUNCED = "announcedNotification";

function announce(notifications) {
    try {
        const stored = localStorage.getItem(ANNOUNCED);
        const { latest, newest } = whatIsNew(notifications, stored === null ? null : Number(stored));
        localStorage.setItem(ANNOUNCED, String(newest));
        if (!latest) return;
        playBell();
        // With push on, the server's push already shows it
        if (!pushEnabledHere()) showPopup(latest);
    } catch (error) {
        console.warn("The new notification could not be announced:", error.name);
    }
}

// For a menu entry that removes itself: the focus stays in the menu instead of being lost
const stayInMenu = (event) => event.preventDefault();

export function Notifications() {
    const { resolvedTheme } = useTheme();
    const isLight = resolvedTheme === 'light';
    const [notifications, setNotifications] = useState([]);
    const [unreadCount, setUnreadCount] = useState(0);
    const menuRef = useRef(null);
    // When the entry that had the focus is removed, the keyboard stays in the menu
    useEffect(() => {
        if (menuRef.current && document.activeElement === document.body) menuRef.current.focus();
    });
    const [loading, setLoading] = useState(true); // only for the first time
    const [canAsk, setCanAsk] = useState(false); // pop-ups neither allowed nor refused yet

    // Looked up each time the menu opens, because Settings can change it too
    const checkPermission = () => setCanAsk(typeof Notification !== "undefined" && Notification.permission === "default");

    const allowPopups = async () => {
        try {
            await Notification.requestPermission();
        } finally {
            checkPermission();
        }
    };

    const fetchNotifications = async () => {
        if (!isAuthenticated()) {
            clearAuth();
            window.location.assign('/login'); // a full load, so nothing of this login stays in memory
            return;
        }

        try {
            const response = await authFetch("/api/notifications");

            if (response.ok) {
                const result = await response.json();
                const newNotifications = result.data || [];
                const newUnreadCount = newNotifications.filter((n) => !n.read).length;

                setNotifications(newNotifications);
                setUnreadCount(newUnreadCount);
                announce(newNotifications);
            }
        } catch (error) {
            console.error("Error fetching notifications:", error);
        } finally {
            setLoading(false);
        }
    };

    const markAsRead = async (id) => {
        try {
            await authFetch(`/api/notifications/${id}`, {
                method: "PATCH",
            });
            fetchNotifications();
        } catch (error) {
            console.error("Error marking as read:", error);
        }
    };

    const markAllAsRead = async () => {
        try {
            await authFetch("/api/notifications", {
                method: "PATCH",
            });
            fetchNotifications();
        } catch (error) {
            console.error("Error marking all as read:", error);
        }
    };

    const deleteNotification = async (id) => {
        try {
            const response = await authFetch(`/api/notifications/${id}`, {
                method: "DELETE",
            });
            if (response.ok) {
                toast.success('Notification deleted');
                fetchNotifications();
            }
        } catch (error) {
            console.error("Error deleting notification:", error);
        }
    };

    const deleteAllNotifications = async () => {
        try {
            const response = await authFetch("/api/notifications", {
                method: "DELETE",
            });
            if (response.ok) {
                toast.success('All notifications cleared');
                fetchNotifications();
            }
        } catch (error) {
            console.error("Error deleting all notifications:", error);
        }
    };

    useEffect(() => {
        fetchNotifications();
        const interval = setInterval(fetchNotifications, 30000);
        return () => clearInterval(interval);
    }, []);

    return (
        <div className={cn(
            "h-10 w-10 border-0 border-ring flex items-center justify-center rounded-lg transition-all duration-100 ease-in-out cursor-pointer relative",
            "hover:border-ring hover:border-2"
        )}>
            <DropdownMenu modal={false} onOpenChange={(open) => open && checkPermission()}>
                <DropdownMenuTrigger asChild className="cursor-pointer">
                    <button className="relative rounded-md" aria-label={unreadCount > 0 ? `Notifications, ${unreadCount} unread` : "Notifications"}>
                        <Bell />
                        {unreadCount > 0 && (
                            <span className="absolute -top-2 -right-2 bg-red-600 text-white text-xs rounded-full h-5 w-5 flex items-center justify-center font-bold">
                                {unreadCount > 9 ? '9+' : unreadCount}
                            </span>
                        )}
                    </button>
                </DropdownMenuTrigger>
                <DropdownMenuContent
                    align="end"
                    ref={menuRef}
                    sideOffset={15}
                    alignOffset={-5}
                    className="notification-dropdown w-[calc(100vw-2rem)] sm:w-96 max-h-[80vh] flex flex-col p-0 overflow-hidden border border-black/5 dark:border-white/10 bg-card shadow-2xl"
                >
                    {/* Header — sticky, never scrolls */}
                    <div className="flex items-center justify-between px-4 py-3 border-b border-black/5 dark:border-white/5 sticky top-0 bg-transparent z-10 shrink-0">
                        <div className="flex flex-col">
                            <p className="font-bold text-sm uppercase tracking-wider text-muted-foreground">Notifications</p>
                        </div>
                        <div className="flex items-center gap-3">
                            {unreadCount > 0 && (
                                <DropdownMenuItem
                                    onSelect={(e) => { stayInMenu(e); markAllAsRead(); }}
                                    className="p-1 cursor-pointer focus:bg-primary/10 text-xs font-semibold text-primary hover:text-primary/80 transition-colors"
                                    >
                                    Mark all read
                                    </DropdownMenuItem>
                            )}
                            {notifications.length > 0 && (
                                <DropdownMenuItem
                                    onSelect={(e) => { stayInMenu(e); deleteAllNotifications(); }}
                                    className="p-1 cursor-pointer focus:bg-primary/10 text-xs font-semibold text-red-600 dark:text-red-400 hover:text-red-700 transition-colors"
                                    >
                                    Clear all
                                    </DropdownMenuItem>
                            )}
                        </div>
                    </div>

                    {canAsk && (
                        <DropdownMenuItem
                            onSelect={(e) => { stayInMenu(e); allowPopups(); }}
                            className="shrink-0 rounded-none cursor-pointer px-4 py-2 text-left text-xs font-semibold text-primary border-b border-black/5 dark:border-white/5 focus:bg-primary/5"
                            >
                            Show alerts on this device
                            </DropdownMenuItem>
                    )}

                    {/* Notifications List — scrolls independently */}
                    <div className="overflow-y-auto flex-1">
                        {loading ? (
                            <div className="p-4 text-center text-muted-foreground">
                                Loading...
                            </div>
                        ) : notifications.length === 0 ? (
                            <div className="p-6 text-center text-muted-foreground">
                                <Bell className="mx-auto h-12 w-12 mb-2 opacity-50" />
                                <p>No notifications</p>
                            </div>
                        ) : (
                            notifications.map((notification) => (
                                // Deleting is its own menu entry, not a button inside one
                                <div
                                    key={notification._id}
                                    className={cn(
                                        "flex items-start border-b border-black/5 dark:border-white/5 last:border-b-0",
                                        !notification.read && "bg-primary/10 dark:bg-primary/5"
                                    )}
                                >
                                    <DropdownMenuItem
                                        className="flex-1 min-w-0 rounded-none p-4 pr-1 cursor-pointer focus:bg-primary/5 transition-colors"
                                        onSelect={() => markAsRead(notification._id)}
                                    >
                                        <div className="flex flex-col gap-1 w-full">
                                            <div>
                                                <span className="font-semibold text-sm block">
                                                    {notification.title}
                                                </span>
                                                <p className="text-sm text-muted-foreground mt-1">
                                                    {notification.message}
                                                </p>
                                            </div>
                                            <div className="flex items-center justify-between mt-2">
                                                <span className="text-xs text-muted-foreground">
                                                    {notification.module}
                                                </span>
                                                <span className="text-xs text-muted-foreground">
                                                    {new Date(notification.createdAt).toLocaleString()}
                                                </span>
                                            </div>
                                        </div>
                                    </DropdownMenuItem>
                                    <div className="flex flex-col items-center gap-2 shrink-0 py-4 pr-3">
                                        {!notification.read && (
                                            <span className="h-2 w-2 bg-blue-500 rounded-full shrink-0">
                                                <span className="sr-only">Unread</span>
                                            </span>
                                        )}
                                        <DropdownMenuItem
                                            onSelect={(e) => { stayInMenu(e); deleteNotification(notification._id); }}
                                            className="p-1 cursor-pointer text-muted-foreground focus:text-red-500 hover:text-red-500"
                                            aria-label={`Delete notification: ${notification.title}`}
                                            title="Delete"
                                        >
                                            <X size={14} />
                                        </DropdownMenuItem>
                                    </div>
                                </div>
                            ))
                        )}
                    </div>
                </DropdownMenuContent>
            </DropdownMenu>
        </div>
    )
}

export function Theme() {
    const { theme, setTheme, resolvedTheme } = useTheme();
    const isLight = resolvedTheme === 'light';
    return (
        <div className={cn("h-10 w-10 border-0 border-ring flex items-center justify-center rounded-lg transition-all duration-100 ease-in-out cursor-pointer",
            "hover:border-ring hover:border-2"
        )} >
            <DropdownMenu modal={false}>
                <DropdownMenuTrigger asChild className="cursor-pointer">
                    <button className="rounded-md" aria-label="Change theme">
                        <Sun className='scale-100 dark:scale-0' />
                        <Moon className='absolute -translate-y-6 scale-0 dark:scale-100' />
                    </button>
                </DropdownMenuTrigger>
                <DropdownMenuContent
                    align="end"
                    sideOffset={15}
                    alignOffset={-5}
                    className="border dark:border-white/10 backdrop-blur-[12px] bg-background/80"
                >
                    <DropdownMenuItem onClick={() => setTheme('light')} className="cursor-pointer">
                        <Sun /> Light
                    </DropdownMenuItem>
                    <DropdownMenuItem onClick={() => setTheme('dark')} className="cursor-pointer">
                        <Moon /> Dark
                    </DropdownMenuItem>
                    <DropdownMenuItem onClick={() => setTheme('system')} className="cursor-pointer">
                        <MonitorCog /> System
                    </DropdownMenuItem>
                </DropdownMenuContent>
            </DropdownMenu>
        </div>
    )
}
