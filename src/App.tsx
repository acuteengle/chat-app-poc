import { useCallback, useEffect, useMemo, useState } from 'react'
import type { FormEvent } from 'react'
import type { Session } from '@supabase/supabase-js'
import { supabase } from './lib/supabase'

type Profile = {
  id: string
  email: string
}

type Chat = {
  id: string
  user_one: string
  user_two: string
  created_at: string
}

type Message = {
  id: number
  chat_id: string
  sender_id: string
  content: string
  created_at: string
}

const formatDate = (value: string) =>
  new Date(value).toLocaleString([], { month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit' })

function App() {
  const [session, setSession] = useState<Session | null>(null)
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [authMode, setAuthMode] = useState<'sign-in' | 'sign-up'>('sign-in')
  const [statusMessage, setStatusMessage] = useState<string | null>(null)
  const [profiles, setProfiles] = useState<Profile[]>([])
  const [chats, setChats] = useState<Chat[]>([])
  const [selectedChatId, setSelectedChatId] = useState<string | null>(null)
  const [messages, setMessages] = useState<Message[]>([])
  const [draftMessage, setDraftMessage] = useState('')
  const [chatEmail, setChatEmail] = useState('')
  const [isCreatingChat, setIsCreatingChat] = useState(false)
  const [isSendingMessage, setIsSendingMessage] = useState(false)

  const currentUserId = session?.user.id ?? null

  const selectedChat = useMemo(
    () => chats.find((chat) => chat.id === selectedChatId) ?? null,
    [chats, selectedChatId],
  )

  const chatLabelById = useMemo(() => {
    const map = new Map<string, string>()
    for (const chat of chats) {
      const otherUserId = chat.user_one === currentUserId ? chat.user_two : chat.user_one
      const otherUserProfile = profiles.find((profile) => profile.id === otherUserId)
      map.set(chat.id, otherUserProfile?.email ?? 'Unknown user')
    }
    return map
  }, [chats, currentUserId, profiles])

  const availableProfiles = useMemo(
    () => profiles.filter((profile) => profile.id !== currentUserId),
    [profiles, currentUserId],
  )

  useEffect(() => {
    void supabase.auth.getSession().then(({ data }) => setSession(data.session))
    const {
      data: { subscription },
    } = supabase.auth.onAuthStateChange((_event, nextSession) => {
      setSession(nextSession)
      setStatusMessage(null)
    })
    return () => subscription.unsubscribe()
  }, [])

  const fetchProfiles = useCallback(async () => {
    const { data, error } = await supabase
      .from('profiles')
      .select('id, email')
      .order('email', { ascending: true })

    if (error) {
      setStatusMessage(error.message)
      return
    }
    setProfiles(data)
  }, [])

  const fetchChats = useCallback(async () => {
    if (!currentUserId) return
    const { data, error } = await supabase
      .from('chats')
      .select('id, user_one, user_two, created_at')
      .or(`user_one.eq.${currentUserId},user_two.eq.${currentUserId}`)
      .order('created_at', { ascending: false })

    if (error) {
      setStatusMessage(error.message)
      return
    }

    setChats(data)
    if (data.length > 0 && !selectedChatId) {
      setSelectedChatId(data[0].id)
    } else if (data.length === 0) {
      setSelectedChatId(null)
    }
  }, [currentUserId, selectedChatId])

  const fetchMessages = useCallback(async (chatId: string) => {
    const { data, error } = await supabase
      .from('messages')
      .select('id, chat_id, sender_id, content, created_at')
      .eq('chat_id', chatId)
      .order('created_at', { ascending: true })

    if (error) {
      setStatusMessage(error.message)
      return
    }
    setMessages(data)
  }, [])

  useEffect(() => {
    if (!currentUserId) {
      setProfiles([])
      setChats([])
      setMessages([])
      setSelectedChatId(null)
      return
    }

    void fetchProfiles()
    void fetchChats()
  }, [currentUserId, fetchChats, fetchProfiles])

  useEffect(() => {
    if (!selectedChatId) {
      setMessages([])
      return
    }

    void fetchMessages(selectedChatId)
  }, [fetchMessages, selectedChatId])

  useEffect(() => {
    if (!selectedChatId) {
      return
    }

    const channel = supabase
      .channel(`messages:${selectedChatId}`)
      .on(
        'postgres_changes',
        {
          event: 'INSERT',
          schema: 'public',
          table: 'messages',
          filter: `chat_id=eq.${selectedChatId}`,
        },
        (payload) => {
          const nextMessage = payload.new as Message
          setMessages((prev) => {
            if (prev.some((message) => message.id === nextMessage.id)) {
              return prev
            }
            return [...prev, nextMessage]
          })
        },
      )
      .subscribe()

    return () => {
      void supabase.removeChannel(channel)
    }
  }, [selectedChatId])

  async function handleAuth(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    setStatusMessage(null)

    const normalizedEmail = email.trim().toLowerCase()
    if (!normalizedEmail || !password) {
      setStatusMessage('Email and password are required.')
      return
    }

    if (authMode === 'sign-up') {
      const { error } = await supabase.auth.signUp({
        email: normalizedEmail,
        password,
        options: {
          emailRedirectTo: import.meta.env.VITE_SITE_URL,
        },
      })
      if (error) {
        setStatusMessage(error.message)
        return
      }
      setStatusMessage('Account created. You can now sign in.')
      setAuthMode('sign-in')
      return
    }

    const { error } = await supabase.auth.signInWithPassword({
      email: normalizedEmail,
      password,
    })
    if (error) {
      setStatusMessage(error.message)
      return
    }

    setEmail('')
    setPassword('')
  }

  async function handleCreateChat(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    setStatusMessage(null)
    setIsCreatingChat(true)

    try {
      if (!currentUserId) return

      const selectedEmail = chatEmail.trim().toLowerCase()
      if (!selectedEmail) {
        setStatusMessage('Choose a user email to start a chat.')
        return
      }

      const targetProfile = profiles.find((profile) => profile.email === selectedEmail)
      if (!targetProfile) {
        setStatusMessage('User not found.')
        return
      }

      if (targetProfile.id === currentUserId) {
        setStatusMessage('You cannot create a chat with yourself.')
        return
      }

      const [userOne, userTwo] = [currentUserId, targetProfile.id].sort()
      const { data, error } = await supabase
        .from('chats')
        .upsert({ user_one: userOne, user_two: userTwo }, { onConflict: 'user_one,user_two' })
        .select('id')
        .single()

      if (error) {
        setStatusMessage(error.message)
        return
      }

      await fetchChats()
      setSelectedChatId(data.id)
      setChatEmail('')
    } finally {
      setIsCreatingChat(false)
    }
  }

  async function handleSendMessage(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    setStatusMessage(null)
    setIsSendingMessage(true)

    try {
      if (!selectedChatId || !currentUserId) {
        return
      }
      const content = draftMessage.trim()
      if (!content) {
        return
      }

      const { error } = await supabase.from('messages').insert({
        chat_id: selectedChatId,
        sender_id: currentUserId,
        content,
      })

      if (error) {
        setStatusMessage(error.message)
        return
      }
      setDraftMessage('')
    } finally {
      setIsSendingMessage(false)
    }
  }

  if (!session) {
    return (
      <main className="min-h-screen bg-slate-950 text-slate-100">
        <div className="mx-auto flex min-h-screen w-full max-w-md items-center p-6">
          <div className="w-full rounded-2xl border border-slate-800 bg-slate-900/80 p-6 shadow-xl shadow-black/20">
            <h1 className="text-2xl font-semibold text-white">Realtime Chat POC</h1>
            <p className="mt-2 text-sm text-slate-400">
              {authMode === 'sign-in' ? 'Sign in to continue.' : 'Create your account.'}
            </p>

            <form className="mt-6 space-y-3" onSubmit={handleAuth}>
              <input
                type="email"
                placeholder="Email"
                className="w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-sm outline-none ring-blue-400 transition focus:ring-2"
                value={email}
                onChange={(event) => setEmail(event.target.value)}
                autoComplete="email"
              />
              <input
                type="password"
                placeholder="Password"
                className="w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-sm outline-none ring-blue-400 transition focus:ring-2"
                value={password}
                onChange={(event) => setPassword(event.target.value)}
                autoComplete={authMode === 'sign-in' ? 'current-password' : 'new-password'}
              />
              <button
                type="submit"
                className="w-full rounded-lg bg-blue-500 px-3 py-2 text-sm font-medium text-white transition hover:bg-blue-400"
              >
                {authMode === 'sign-in' ? 'Sign in' : 'Create account'}
              </button>
            </form>

            <button
              type="button"
              className="mt-3 w-full rounded-lg border border-slate-700 px-3 py-2 text-sm text-slate-300 transition hover:border-slate-500"
              onClick={() => setAuthMode((prev) => (prev === 'sign-in' ? 'sign-up' : 'sign-in'))}
            >
              {authMode === 'sign-in' ? 'Need an account? Sign up' : 'Already have an account? Sign in'}
            </button>

            {statusMessage ? <p className="mt-4 text-sm text-amber-300">{statusMessage}</p> : null}
          </div>
        </div>
      </main>
    )
  }

  return (
    <main className="min-h-screen bg-slate-950 text-slate-100">
      <div className="mx-auto grid min-h-screen w-full max-w-6xl grid-cols-1 gap-4 p-4 md:grid-cols-[340px_1fr]">
        <aside className="rounded-2xl border border-slate-800 bg-slate-900/80 p-4">
          <div className="flex items-center justify-between">
            <div>
              <h2 className="text-lg font-semibold text-white">Chats</h2>
              <p className="text-xs text-slate-400">{session.user.email}</p>
            </div>
            <button
              className="rounded-lg border border-slate-700 px-2 py-1 text-xs text-slate-300 hover:border-slate-500"
              onClick={() => void supabase.auth.signOut()}
              type="button"
            >
              Sign out
            </button>
          </div>

          <form className="mt-4 space-y-2" onSubmit={handleCreateChat}>
            <label className="text-xs uppercase tracking-wide text-slate-400">New chat</label>
            <select
              className="w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-sm outline-none ring-blue-400 transition focus:ring-2"
              value={chatEmail}
              onChange={(event) => setChatEmail(event.target.value)}
            >
              <option value="">Choose user by email</option>
              {availableProfiles.map((profile) => (
                <option key={profile.id} value={profile.email}>
                  {profile.email}
                </option>
              ))}
            </select>
            <button
              type="submit"
              disabled={isCreatingChat}
              className="w-full rounded-lg bg-emerald-500 px-3 py-2 text-sm font-medium text-white transition hover:bg-emerald-400 disabled:cursor-not-allowed disabled:opacity-70"
            >
              {isCreatingChat ? 'Creating...' : 'Create chat'}
            </button>
          </form>

          <div className="mt-5 space-y-2">
            {chats.length === 0 ? (
              <p className="rounded-lg border border-slate-800 bg-slate-950 p-3 text-sm text-slate-400">
                No chats yet. Create one above.
              </p>
            ) : (
              chats.map((chat) => {
                const isActive = chat.id === selectedChatId
                return (
                  <button
                    key={chat.id}
                    type="button"
                    onClick={() => setSelectedChatId(chat.id)}
                    className={`w-full rounded-lg border px-3 py-2 text-left text-sm transition ${
                      isActive
                        ? 'border-blue-500 bg-blue-500/10 text-blue-100'
                        : 'border-slate-800 bg-slate-950 text-slate-200 hover:border-slate-700'
                    }`}
                  >
                    <p className="font-medium">{chatLabelById.get(chat.id)}</p>
                    <p className="mt-1 text-xs text-slate-400">{formatDate(chat.created_at)}</p>
                  </button>
                )
              })
            )}
          </div>
        </aside>

        <section className="flex min-h-[560px] flex-col rounded-2xl border border-slate-800 bg-slate-900/80">
          <header className="border-b border-slate-800 px-4 py-3">
            <h2 className="text-lg font-semibold text-white">
              {selectedChat ? chatLabelById.get(selectedChat.id) : 'Select a chat'}
            </h2>
          </header>

          <div className="flex-1 space-y-3 overflow-y-auto p-4">
            {!selectedChat ? (
              <p className="text-sm text-slate-400">Choose a chat to view messages.</p>
            ) : messages.length === 0 ? (
              <p className="text-sm text-slate-400">No messages yet. Send the first one.</p>
            ) : (
              messages.map((message) => {
                const mine = message.sender_id === currentUserId
                return (
                  <div key={message.id} className={`flex ${mine ? 'justify-end' : 'justify-start'}`}>
                    <div
                      className={`max-w-[75%] rounded-2xl px-3 py-2 text-sm ${
                        mine ? 'bg-blue-500 text-white' : 'bg-slate-800 text-slate-100'
                      }`}
                    >
                      <p>{message.content}</p>
                      <p className="mt-1 text-[11px] opacity-70">{formatDate(message.created_at)}</p>
                    </div>
                  </div>
                )
              })
            )}
          </div>

          <form className="border-t border-slate-800 p-4" onSubmit={handleSendMessage}>
            <div className="flex gap-2">
              <input
                value={draftMessage}
                onChange={(event) => setDraftMessage(event.target.value)}
                placeholder={selectedChat ? 'Type a message...' : 'Select a chat first'}
                disabled={!selectedChat}
                className="w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-sm outline-none ring-blue-400 transition focus:ring-2 disabled:cursor-not-allowed disabled:opacity-70"
              />
              <button
                type="submit"
                disabled={!selectedChat || isSendingMessage}
                className="rounded-lg bg-blue-500 px-4 py-2 text-sm font-medium text-white transition hover:bg-blue-400 disabled:cursor-not-allowed disabled:opacity-70"
              >
                Send
              </button>
            </div>
            {statusMessage ? <p className="mt-2 text-sm text-amber-300">{statusMessage}</p> : null}
          </form>
        </section>
      </div>
    </main>
  )
}

export default App
