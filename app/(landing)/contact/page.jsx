'use client';

import { useState } from 'react';
import { toast } from 'sonner';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Textarea } from '@/components/ui/textarea';

const EMPTY = { name: '', email: '', subject: '', message: '' };

export default function ContactPage() {
  const [form, setForm] = useState(EMPTY);
  const [sending, setSending] = useState(false);
  const [sent, setSent] = useState(false);

  const field = (name) => ({
    id: name,
    required: true,
    value: form[name],
    onChange: (e) => setForm((prev) => ({ ...prev, [name]: e.target.value })),
  });

  const handleSubmit = async (e) => {
    e.preventDefault();
    setSending(true);
    try {
      const res = await fetch('/api/feedback', {
        credentials: 'omit', // sent as typed, also by someone who is logged in
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ ...form, type: 'contact' }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.message);
      setForm(EMPTY);
      setSent(true);
    } catch (error) {
      toast.error(error.message || 'Your message could not be sent. Please try again.');
    } finally {
      setSending(false);
    }
  };

  return (
    <main className="w-full max-w-xl mx-auto px-4 pt-28 pb-16">
      <h1 className="text-3xl font-bold text-foreground">Contact us</h1>
      <p className="mt-2 text-muted-foreground">Ask a question or tell us what went wrong. We reply by email.</p>
      {sent ? (
        <p role="status" className="mt-8 rounded-xl border border-border bg-muted/50 p-6 text-foreground">
          Thank you! Your message has been sent.
        </p>
      ) : (
        <form onSubmit={handleSubmit} className="mt-8 space-y-5">
          <div className="space-y-2">
            <Label htmlFor="name">Name</Label>
            <Input {...field('name')} maxLength={100} autoComplete="name" />
          </div>
          <div className="space-y-2">
            <Label htmlFor="email">Email</Label>
            <Input {...field('email')} type="email" maxLength={200} autoComplete="email" />
          </div>
          <div className="space-y-2">
            <Label htmlFor="subject">Subject</Label>
            <Input {...field('subject')} maxLength={150} />
          </div>
          <div className="space-y-2">
            <Label htmlFor="message">Message</Label>
            <Textarea {...field('message')} rows={6} maxLength={5000} />
          </div>
          <Button type="submit" disabled={sending}>{sending ? 'Sending…' : 'Send message'}</Button>
        </form>
      )}
    </main>
  );
}
