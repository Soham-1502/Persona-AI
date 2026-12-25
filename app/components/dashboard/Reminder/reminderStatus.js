/** Status shown to the user. Only "completed" is stored; the rest depends on the current time. */
export function getReminderStatus(reminder) {
    const date = new Date(reminder.date);
    const now = new Date();

    if (reminder.status === 'completed') return 'completed';
    if (date < now) return 'overdue';
    if (date.toDateString() === now.toDateString()) return 'today';
    return 'upcoming';
}

export function matchesFilter(reminder, filter) {
    const status = getReminderStatus(reminder);
    if (filter === 'all') return true;
    if (filter === 'pending') return status !== 'completed';
    if (filter === 'upcoming') return status === 'upcoming' || status === 'today';
    return status === filter;
}
