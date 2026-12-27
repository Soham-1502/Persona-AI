"use client";

import { useState } from "react";
import { authFetch } from "@/lib/auth-client";
import SettingsModal from "@/app/components/shared/sidebar/SettingsModal";

/**
 * Tells someone who just set a reminder, with reminder emails and push both off, that it rings only
 * while the site is open. `check` is called after a reminder is made or given a new time.
 */
export function useAlertsNotice() {
    const [alertsOff, setAlertsOff] = useState(false);

    const readSettings = async () => {
        try {
            const res = await authFetch("/api/settings");
            if (!res.ok) return;
            // Push that is on for the account reaches another device, even when this browser has none
            const { settings } = await res.json();
            setAlertsOff(!settings.reminderEmails && !settings.push);
        } catch { /* no connection: say nothing */ }
    };

    const check = (reminder) => {
        if (new Date(reminder.date) > new Date()) readSettings();
    };

    return { alertsOff, check, readSettings };
}

export function AlertsNotice({ alertsOff, onSettingsClosed, color, buttonColor }) {
    const [settingsOpen, setSettingsOpen] = useState(false);

    const closeSettings = () => {
        setSettingsOpen(false);
        onSettingsClosed();
    };

    return (
        <>
            {/* Always there, so that screen readers hear the message when it appears */}
            <div role="status">
                {alertsOff && (
                    <div className="flex flex-wrap items-center gap-2 pb-1 text-xs font-medium" style={{ color }}>
                        <span>This reminder rings only while PersonaAI is open.</span>
                        <button
                            type="button"
                            onClick={() => setSettingsOpen(true)}
                            className="rounded-full px-3 py-1.5 font-bold text-white hover:opacity-90"
                            style={{ backgroundColor: buttonColor }}
                        >
                            Turn on alerts
                        </button>
                    </div>
                )}
            </div>
            <SettingsModal isOpen={settingsOpen} onClose={closeSettings} tab="notifications" />
        </>
    );
}
