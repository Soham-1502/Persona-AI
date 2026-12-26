import { DEFAULT_TIME_ZONE } from "@/lib/activity";

/**
 * An update that erases a chat's text and title. What stays is one empty entry for each day the user
 * wrote on, so the streak still counts it and the chat can't be saved again. The days are those of
 * the user's time zone (India unless they have another), which is how the streak counts them.
 * Use it with { updatePipeline: true, timestamps: false }.
 */
export function eraseChat(timeZone = DEFAULT_TIME_ZONE) {
    const written = {
        $filter: {
            input: { $ifNull: ["$messages", []] },
            cond: { $and: [{ $eq: ["$$this.role", "user"] }, { $eq: [{ $type: "$$this.timestamp" }, "date"] }] },
        },
    };
    const days = {
        $setUnion: [{
            $map: { input: written, in: { $dateTrunc: { date: "$$this.timestamp", unit: "day", timezone: timeZone } } },
        }],
    };
    return [{
        $set: {
            isDeleted: true,
            title: "",
            messages: { $map: { input: days, as: "day", in: { role: "user", timestamp: "$$day" } } },
        },
    }];
}
