// Application ownership: Anonymous portfolio visitor chat, inquiry form forwarding to Agent Orchestrator, and direct consultation booking.
import { FormEvent, useEffect, useRef, useState } from "react";
import { api } from "../api";
import type { CalendarSlot, ChatMessage } from "../../shared/types";
import { ChatResponse, responseActions } from "../components/ChatResponse";

type DisplayMessage = ChatMessage & {
  sender?: "visitor" | "agent";
  senderName?: string;
};

type BookingFlow = { step: "slot"; slots: CalendarSlot[] };
type ContactPurpose = "inquiry" | "booking";

const formatSlot = (value: string) =>
  new Intl.DateTimeFormat(undefined, {
    weekday: "long",
    month: "long",
    day: "numeric",
    hour: "numeric",
    minute: "2-digit",
    timeZoneName: "short",
  }).format(new Date(value));

const suggestions = [
  { label: "Profile", prompt: "Give me a quick overview of Oskar’s profile.", href: "/#profile" },
  { label: "Main expertise", prompt: "What are Oskar’s main areas of expertise?", href: "/#expertise" },
  { label: "Selected work", prompt: "Summarize Oskar’s selected technical work and recommend the most relevant project.", href: "/#work" },
  { label: "Experience", prompt: "Summarize Oskar’s professional experience and career progression.", href: "/#experience" },
  { label: "Teaching", prompt: "Tell me about Oskar’s graduate cloud computing course.", href: "/#teaching" },
  { label: "Writing", prompt: "Recommend a technical article from Oskar’s blog.", href: "/#writing" },
  { label: "Consulting", prompt: "How can Oskar help through consulting?", href: "/#consulting" },
  { label: "Contact", prompt: "I want to contact Oskar about working together.", href: "/#contact" },
];

export function Chat() {
  const starterPrompt = new URLSearchParams(window.location.search).get("prompt")?.slice(0, 400) ?? "";
  const [messages, setMessages] = useState<DisplayMessage[]>([
    {
      role: "assistant",
      sender: "agent",
      senderName: "Portfolio Agent",
      content:
        "Hi — ask about Oskar’s profile, expertise, projects, teaching, writing, or consulting. This chat is anonymous and clears on refresh. Click **Contact Oskar** anytime to send an inquiry or book a consultation.",
    },
  ]);
  const [input, setInput] = useState(starterPrompt);
  const [busy, setBusy] = useState(false);
  const [contactOpen, setContactOpen] = useState(false);
  const [contactPurpose, setContactPurpose] = useState<ContactPurpose>("inquiry");
  const [bookingFlow, setBookingFlow] = useState<BookingFlow | null>(null);
  const [bookingProfile, setBookingProfile] = useState<{ name: string; email: string; topic: string } | null>(null);
  const [contact, setContact] = useState({ name: "", email: "", company: "", intent: "" });
  const end = useRef<HTMLDivElement>(null);

  useEffect(() => {
    end.current?.scrollIntoView({ behavior: "smooth" });
  }, [messages, busy]);

  const showAvailability = async () => {
    const { slots } = await api.calendarSlots();
    if (slots.length === 0) {
      setBookingFlow(null);
      setMessages((value) => [
        ...value,
        {
          role: "assistant",
          sender: "agent",
          senderName: "Portfolio Agent",
          content:
            "Oskar does not have any public consultation times open right now. Your inquiry has already been delivered to him — he will follow up by email to coordinate a time that works for you.",
        },
      ]);
      return;
    }
    setBookingFlow({ step: "slot", slots });
    setMessages((value) => [
      ...value,
      {
        role: "assistant",
        sender: "agent",
        senderName: "Portfolio Agent",
        content: `Here are Oskar’s open consultation times in your timezone:\n\n${slots
          .map(
            (slot, index) =>
              `${index + 1}. **${formatSlot(slot.startsAt)}** · ${Math.round(
                (new Date(slot.endsAt).valueOf() - new Date(slot.startsAt).valueOf()) / 60_000,
              )} minutes`,
          )
          .join("\n")}\n\nReply with the **number** you want, or type **cancel**.`,
      },
    ]);
  };

  const reserveSlot = async (slot: CalendarSlot, profile: { name: string; email: string; topic: string }) => {
    setBusy(true);
    try {
      const result = await api.bookCalendarSlot({
        slotId: slot.id,
        name: profile.name,
        email: profile.email,
        topic: profile.topic,
      });
      setBookingFlow(null);
      setMessages((value) => [
        ...value,
        {
          role: "assistant",
          sender: "agent",
          senderName: "Portfolio Agent",
          content: `**Your consultation is confirmed.**\n\n**When:** ${formatSlot(result.booking.startsAt)}\n**Topic:** ${result.booking.topic}\n\n**Next steps:**\n1. Check **${result.booking.email}** for your confirmation email and calendar details.\n2. [Add the meeting to your calendar (.ics with 24-hour reminder)](${result.calendarUrl}) and save your [Google Meet link](${result.meetingUrl}).\n3. If you and Oskar decide to collaborate after the call, he will invite you to a private workspace on Agent Orchestrator.`,
        },
      ]);
    } catch (error) {
      setBookingFlow(null);
      setMessages((value) => [
        ...value,
        {
          role: "assistant",
          sender: "agent",
          senderName: "Portfolio Agent",
          content: `I couldn’t reserve that time: ${error instanceof Error ? error.message : "Please try again."}`,
        },
      ]);
    } finally {
      setBusy(false);
    }
  };

  const send = async (text: string) => {
    const answer = text.trim();
    if (!answer || busy) return;

    if (bookingFlow) {
      const userMessage: DisplayMessage = { role: "user", sender: "visitor", senderName: "You", content: answer };
      setInput("");
      if (/^(cancel|stop|never mind)$/i.test(answer)) {
        setBookingFlow(null);
        setMessages((value) => [
          ...value,
          userMessage,
          {
            role: "assistant",
            sender: "agent",
            senderName: "Portfolio Agent",
            content: "No problem — I cancelled the booking flow. No time was reserved.",
          },
        ]);
        return;
      }
      const selected = bookingFlow.slots[Number.parseInt(answer, 10) - 1];
      if (!selected) {
        setMessages((value) => [
          ...value,
          userMessage,
          {
            role: "assistant",
            sender: "agent",
            senderName: "Portfolio Agent",
            content: `Please reply with a number from 1 to ${bookingFlow.slots.length}, or type **cancel**.`,
          },
        ]);
        return;
      }
      if (!bookingProfile) {
        setBookingFlow(null);
        setContactPurpose("booking");
        setContactOpen(true);
        return;
      }
      setMessages((value) => [
        ...value,
        userMessage,
        {
          role: "assistant",
          sender: "agent",
          senderName: "Portfolio Agent",
          content: `Reserving **${formatSlot(selected.startsAt)}** for **${bookingProfile.name}** (${bookingProfile.email})…`,
        },
      ]);
      await reserveSlot(selected, bookingProfile);
      return;
    }

    const repeatsAvailabilityCheck =
      /^(check|try|look)( again)?[.!]?$/i.test(answer) &&
      messages.slice(-3).some((message) => /consultation times|available times|open consultation/i.test(message.content));
    const wantsBooking =
      /\b(book|schedule)\b.*\b(session|consultation|meeting|time|calendar)\b/i.test(answer) ||
      /\b(check|show|see|want)\b.*\b(availability|available|calendar|consultation|meeting|time)\b/i.test(answer) ||
      repeatsAvailabilityCheck;

    if (wantsBooking && !bookingProfile) {
      setContact((value) => ({ ...value, intent: value.intent || answer }));
      setContactPurpose("booking");
      setMessages((value) => [
        ...value,
        { role: "user", sender: "visitor", senderName: "You", content: answer },
        {
          role: "assistant",
          sender: "agent",
          senderName: "Portfolio Agent",
          content:
            "Fill in your name, email, and topic below so I can send your inquiry to Oskar and show his live consultation availability right here.",
        },
      ]);
      setContactOpen(true);
      setInput("");
      return;
    }

    if (wantsBooking) {
      setMessages((value) => [...value, { role: "user", sender: "visitor", senderName: "You", content: answer }]);
      setInput("");
      setBusy(true);
      try {
        await showAvailability();
      } catch (error) {
        setMessages((value) => [
          ...value,
          {
            role: "assistant",
            sender: "agent",
            senderName: "Portfolio Agent",
            content: `I couldn’t load availability: ${error instanceof Error ? error.message : "Please try again."}`,
          },
        ]);
      } finally {
        setBusy(false);
      }
      return;
    }

    if (/\b(add|talk to|contact|include|meet|email|reach)\s+(oskar|him|you)\b/i.test(answer)) {
      setContact((value) => ({ ...value, intent: value.intent || answer }));
      setContactPurpose("inquiry");
      setMessages((value) => [
        ...value,
        { role: "user", sender: "visitor", senderName: "You", content: answer },
        {
          role: "assistant",
          sender: "agent",
          senderName: "Portfolio Agent",
          content:
            "Sure — share your name, email, and what you’d like help with in the short form, and I’ll deliver your inquiry directly to Oskar’s consulting inbox.",
        },
      ]);
      setContactOpen(true);
      setInput("");
      return;
    }

    const next: DisplayMessage[] = [
      ...messages,
      { role: "user", sender: "visitor", senderName: "You", content: answer },
    ];
    setMessages(next);
    setInput("");
    setBusy(true);
    try {
      const result = await api.chat(next.map(({ role, content }) => ({ role, content })));
      setMessages((value) => [
        ...value,
        { role: "assistant", sender: "agent", senderName: "Portfolio Agent", content: result.answer },
      ]);
    } catch (error) {
      setMessages((value) => [
        ...value,
        {
          role: "assistant",
          sender: "agent",
          senderName: "Portfolio Agent",
          content: `I hit a temporary problem: ${error instanceof Error ? error.message : "Please try again."}`,
        },
      ]);
    } finally {
      setBusy(false);
    }
  };

  const submit = (event: FormEvent) => {
    event.preventDefault();
    void send(input);
  };

  const submitInquiryForm = async (event: FormEvent) => {
    event.preventDefault();
    setBusy(true);
    try {
      const transcript = messages.map(({ role, content }) => ({ role, content }));
      await api.submitInquiry({
        name: contact.name.trim(),
        email: contact.email.trim(),
        company: contact.company.trim() || undefined,
        message: contact.intent.trim(),
        transcript,
      });
      const profile = {
        name: contact.name.trim(),
        email: contact.email.trim(),
        topic: contact.intent.trim(),
      };
      setBookingProfile(profile);
      setContactOpen(false);

      if (contactPurpose === "booking") {
        setMessages((value) => [
          ...value,
          {
            role: "assistant",
            sender: "agent",
            senderName: "Portfolio Agent",
            content: `**Thanks, ${profile.name} — your inquiry has been sent to Oskar.**\n\n**Next steps:**\n1. Pick an open consultation slot below to lock in a Google Meet call right now.\n2. Once booked, we’ll email your invite and calendar reminder to **${profile.email}**.\n3. After reviewing your note, Oskar can also follow up by email or invite you to a private consulting workspace.`,
          },
        ]);
        await showAvailability();
      } else {
        setMessages((value) => [
          ...value,
          {
            role: "assistant",
            sender: "agent",
            senderName: "Portfolio Agent",
            content: `**Thanks, ${profile.name} — your inquiry has been delivered to Oskar.**\n\n**What happens next:**\n1. Oskar has received your message and chat context in his private consulting inbox.\n2. He will review it and reply directly to **${profile.email}** (and if you decide to work together, he’ll send you a private workspace invite).\n3. Want to book a live intro call right now? Reply **"check availability"** and I’ll show Oskar’s open times — or keep asking questions here.`,
          },
        ]);
      }
      setContactPurpose("inquiry");
    } catch (error) {
      alert(error instanceof Error ? error.message : "Could not send your inquiry");
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="chat-shell">
      <header className="chat-header">
        <a className="brand" href="/">
          <span className="brand-mark">OA</span>
          <span>Oskar Ablimit</span>
        </a>
        <div className="chat-status">
          <span className="status-dot" />
          Anonymous · Clears on refresh
        </div>
        <a href="/" className="close-chat">
          Website view ×
        </a>
      </header>
      <div className="chat-main">
        <aside className="chat-intro">
          <span className="eyebrow">CONVERSATIONAL PORTFOLIO</span>
          <h1>What would you like to explore?</h1>
          <p>
            The agent uses Oskar’s published portfolio, articles, and consulting overview. It stays
            anonymous unless you choose to send an inquiry or book a call.
          </p>
          <div className="privacy-note">
            <strong>Anonymous by default</strong>
            <p>
              This conversation stays in browser memory and clears when you refresh. Nothing is
              shared with Oskar until you submit the Contact Oskar form.
            </p>
          </div>
        </aside>
        <section className="conversation" aria-live="polite">
          <div className="messages">
            {messages.map((message, index) => {
              const isAgent = message.role === "assistant";
              const actions =
                isAgent && index === messages.length - 1 ? responseActions(message.content, false) : [];
              return (
                <div className={`message ${message.role} ${message.sender ?? ""}`} key={index}>
                  <span>{message.senderName ?? (isAgent ? "AGENT" : "YOU")}</span>
                  <div className="message-body">
                    {isAgent ? (
                      <ChatResponse content={message.content} />
                    ) : (
                      message.content.split("\n").map((line, i) => <p key={i}>{line || <br />}</p>)
                    )}
                    {actions.length > 0 && (
                      <div className="response-actions">
                        {actions.map((action) =>
                          action.href ? (
                            <a href={action.href} key={action.label}>
                              {action.label} <span>→</span>
                            </a>
                          ) : (
                            <button
                              type="button"
                              key={action.label}
                              onClick={() => {
                                setContactPurpose("inquiry");
                                setContactOpen(true);
                              }}
                            >
                              {action.label} <span>+</span>
                            </button>
                          ),
                        )}
                      </div>
                    )}
                  </div>
                </div>
              );
            })}
            {busy && (
              <div className="message assistant agent">
                <span>AGENT</span>
                <div className="thinking">Thinking…</div>
              </div>
            )}
            <div ref={end} />
          </div>

          {messages.length <= 2 && (
            <div className="suggestions">
              {suggestions.map((item) => (
                <div className="suggestion-card" key={item.label}>
                  <button onClick={() => void send(item.prompt)}>
                    <small>{item.label}</small>
                    <span>{item.prompt}</span>
                    <b>Ask →</b>
                  </button>
                  <a href={item.href}>Open section →</a>
                </div>
              ))}
            </div>
          )}

          <form className="composer" onSubmit={submit}>
            <textarea
              value={input}
              onChange={(e) => setInput(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === "Enter" && !e.shiftKey) {
                  e.preventDefault();
                  void send(input);
                }
              }}
              placeholder="Ask a question or describe what you need…"
              rows={2}
            />
            <div>
              <button
                type="button"
                className="add-oskar"
                onClick={() => {
                  setContactPurpose("inquiry");
                  setContactOpen(true);
                }}
              >
                + Contact Oskar
              </button>
              <button className="send-button" disabled={busy || !input.trim()} aria-label="Send">
                ↑
              </button>
            </div>
          </form>
        </section>
      </div>

      {contactOpen && (
        <div className="modal-backdrop">
          {contactPurpose === "inquiry" ? (
            <div className="handoff-modal handoff-modal--gadget">
              <button
                type="button"
                className="modal-close"
                aria-label="Close contact form"
                onClick={() => setContactOpen(false)}
              >
                ×
              </button>
              <iframe
                className="handoff-modal-iframe"
                src="https://app.oskarcode.com/g/consulting-intake?embed=1"
                title="Consulting Intake Form"
              />
              <div className="handoff-modal-footer">
                <button
                  type="button"
                  className="button secondary"
                  onClick={() => setContactPurpose("booking")}
                >
                  Want to book a Google Meet slot instead?
                </button>
              </div>
            </div>
          ) : (
            <form className="handoff-modal" onSubmit={submitInquiryForm}>
              <button type="button" className="modal-close" onClick={() => setContactOpen(false)}>
                ×
              </button>
              <span className="eyebrow">BOOK A SESSION</span>
              <h2>Share your details to view open times</h2>
              <p>
                Your details will be used to confirm your Google Meet booking and send your
                calendar invite.
              </p>
              <label>
                Name
                <input
                  required
                  value={contact.name}
                  onChange={(e) => setContact({ ...contact, name: e.target.value })}
                />
              </label>
              <label>
                Email
                <input
                  required
                  type="email"
                  value={contact.email}
                  onChange={(e) => setContact({ ...contact, email: e.target.value })}
                />
              </label>
              <label>
                Company <small>optional</small>
                <input
                  value={contact.company}
                  onChange={(e) => setContact({ ...contact, company: e.target.value })}
                />
              </label>
              <label>
                What would you like help with?
                <textarea
                  required
                  value={contact.intent}
                  onChange={(e) => setContact({ ...contact, intent: e.target.value })}
                />
              </label>
              <label className="consent">
                <input required type="checkbox" /> I consent to share my contact details and chat
                context with Oskar.
              </label>
              <button className="button primary" disabled={busy}>
                Continue to availability
              </button>
            </form>
          )}
        </div>
      )}
    </div>
  );
}
