"use client";

import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle, DialogTrigger } from "@/components/ui/dialog";
import { CRISIS_LINES, OTHER_COUNTRIES } from "@/lib/crisis-help";

const link = "block rounded-xl border p-4 font-semibold hover:bg-primary/10 focus-visible:outline-2 focus-visible:outline-primary";

// Needs no AI, and nothing about it is stored: who opens it is their own business
export function UrgentHelp({ color }) {
    return (
        <Dialog>
            <DialogTrigger className="mx-auto mt-2 block rounded-md px-2 py-1 text-xs font-bold underline underline-offset-2" style={{ color }}>
                Need urgent help?
            </DialogTrigger>
            <DialogContent className="sm:max-w-md max-h-[90dvh] overflow-y-auto">
                <DialogHeader>
                    <DialogTitle>Need urgent help?</DialogTitle>
                    <DialogDescription>
                        The mentor is an AI, not an emergency service. If you or someone else is in danger, call one of
                        these now, or ask someone you trust to be with you.
                    </DialogDescription>
                </DialogHeader>
                <ul className="flex flex-col gap-2">
                    {CRISIS_LINES.map((line) => (
                        <li key={line.number}>
                            <a href={`tel:${line.number}`} className={link}>
                                <span className="block text-2xl">{line.number}</span>
                                <span className="block text-sm font-normal">{line.name}</span>
                            </a>
                        </li>
                    ))}
                    <li>
                        <a href={OTHER_COUNTRIES.url} target="_blank" rel="noopener noreferrer" className={link}>
                            <span className="block">{OTHER_COUNTRIES.name}</span>
                            <span className="block text-sm font-normal">Free helplines in other countries (opens a new tab)</span>
                        </a>
                    </li>
                </ul>
            </DialogContent>
        </Dialog>
    );
}
