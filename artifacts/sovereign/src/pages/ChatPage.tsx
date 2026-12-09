import { useState, useEffect, useRef, useCallback, useMemo } from 'react';
import { useNavigate, useParams, useSearchParams } from 'react-router-dom';
import { useAuth } from '@/hooks/useAuth';
import { useRole } from '@/hooks/useRole.tsx';
import { useLanguage } from '@/i18n/LanguageContext';
import { Button } from '@/components/ui/button';
import { Avatar, AvatarFallback, AvatarImage } from '@/components/ui/avatar';
import { Textarea } from '@/components/ui/textarea';
import { Send, Loader2, User, ArrowLeft, ArrowRight, Mic, Image as ImageIcon, X, Shield, Briefcase, ChevronDown, ChevronUp, Globe, Calendar, FileText, Building2, DollarSign, UserCheck, MoreHorizontal, AlertCircle, ShieldCheck, CheckCheck, Info, XCircle } from 'lucide-react';
import { supabase } from '@/integrations/supabase/client';
import { toast } from 'sonner';
import { cn } from '@/lib/utils';
import { encryptForRecipient, decryptFromSender, isEncryptedMessage, ensureUserE2EReady, storeOwnMessagePlaintext, getOwnMessagePlaintext, initE2EKeys } from '@/utils/e2eManager';
import { resumeAudioContext } from '@/utils/sounds';
import { DealCardInline } from '@/components/deals/DealCardInline';
// STEP 4: Add getStoredKeysSecure import
import { getStoredKeysSecure } from '@/utils/encryption';

interface Profile {
  id: string;
  username: string | null;
  display_name: string | null;
  avatar_url: string | null;
}

interface Message {
  id: string;
  sender_id: string;
  receiver_id: string;
  content: string;
  created_at: string;
  is_read: boolean | null;
  category: string;
  parent_id: string | null;
  voice_url?: string | null;
  media_url?: string | null;
  media_type?: string | null;
  is_edited?: boolean | null;
  edited_at?: string | null;
  expires_at?: string | null;
  deal_id?: string | null;
  sender_role?: string | null;
  managed_celebrity_id?: string | null;
  _decryptionFailed?: boolean;
}

interface Deal {
  id: string;
  deal_type: string | null;
  company_name: string | null;
  budget_range: string | null;
  timeline: string | null;
  details: string | null;
  website_url: string | null;
  budget_cycle: string | null;
  deliverables: string | null;
  exclusivity: string | null;
  why_them: string | null;
  status: string;
  celebrity_id: string | null;
  sender_id: string | null;
  budget_currency: string | null;
}

export default function ChatPage() {
  const { userId } = useParams<{ userId: string }>();
  const [searchParams] = useSearchParams();
  const dealId = searchParams.get('dealId');
  const { user } = useAuth();
  const { role, managedCelebrityId } = useRole();
  const { isRTL, t } = useLanguage();
  const tLocal = (ar: string, en: string) => isRTL ? ar : en;
  const navigate = useNavigate();

  const [messages, setMessages] = useState<Message[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [replyContent, setReplyContent] = useState('');
  const [isSending, setIsSending] = useState(false);
  const [showVoice, setShowVoice] = useState(false);
  const [mediaPreview, setMediaPreview] = useState<{ file: File; url: string } | null>(null);
  const [recipient, setRecipient] = useState<Profile | null>(null);
  const [deal, setDeal] = useState<Deal | null>(null);
  const [showDealDetails, setShowDealDetails] = useState(false);
  const [celebrityProfile, setCelebrityProfile] = useState<Profile | null>(null);
  const [dealCache, setDealCache] = useState<Map<string, Deal>>(new Map());
  const [recipientE2EReady, setRecipientE2EReady] = useState<boolean | null>(null);
  // STEP 5: Add e2eReady state
  const e2eReadyRef = useRef<boolean | null>(null);
  const [e2eReady, setE2eReady] = useState<boolean | null>(null);
  // BUG 1 FIX: Convert from useState to useRef to prevent re-renders
  const managedCelebrityProfilesRef = useRef<Map<string, Profile>>(new Map());
  const ownMessagesCacheRef = useRef<Map<string, string>>(new Map());
  const fileInputRef = useRef<HTMLInputElement>(null);
  const scrollRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLTextAreaElement>(null);
  const isMountedRef = useRef(true);
  const loadMessagesRef = useRef<(() => Promise<void>) | undefined>(undefined);
  // Refs for realtime callback to access current values without stale closures
  const userIdRef = useRef(userId);
  const dealIdRef = useRef(dealId);
  const dealRef = useRef(deal);
  const userRef = useRef(user);
  const roleRef = useRef(role);
  const managedCelebrityIdRef = useRef(managedCelebrityId);

  useEffect(() => { userIdRef.current = userId; }, [userId]);
  useEffect(() => { dealIdRef.current = dealId; }, [dealId]);
  useEffect(() => { dealRef.current = deal; }, [deal]);
  useEffect(() => { userRef.current = user; }, [user]);
  useEffect(() => { roleRef.current = role; }, [role]);
  useEffect(() => { managedCelebrityIdRef.current = managedCelebrityId; }, [managedCelebrityId]);

  // Fetch managed celebrity profile for display
  const fetchManagedCelebrityProfile = useCallback(async (celebrityId: string): Promise<Profile | null> => {
    if (managedCelebrityProfilesRef.current.has(celebrityId)) {
      return managedCelebrityProfilesRef.current.get(celebrityId) || null;
    }
    try {
      const { data } = await supabase
        .from('profiles')
        .select('id, username, display_name, avatar_url')
        .eq('id', celebrityId)
        .single();
      if (data) {
        const profile = data as Profile;
        managedCelebrityProfilesRef.current.set(celebrityId, profile);
        return profile;
      }
    } catch (error) {
      console.error('Error fetching managed celebrity profile:', error);
    }
    return null;
  }, []);

  // Determine display profile based on role and deal context
  const getDisplayProfile = useCallback((): Profile | null => {
    if (!dealId || !deal) return recipient;

    // If current user is the deal sender (company), show celebrity profile
    if (user && deal.sender_id === user.id) {
      return celebrityProfile;
    }

    // Agent side: show company profile (recipient)
    // Celebrity side (Ask Talent): show agent profile (recipient)
    return recipient;
  }, [dealId, deal, user, recipient, celebrityProfile]);

  // Fetch recipient profile
  useEffect(() => {
    if (!userId) return;
    const fetchRecipient = async () => {
      const { data } = await supabase
        .from('profiles')
        .select('id, username, display_name, avatar_url')
        .eq('id', userId)
        .single();
      if (data) setRecipient(data as Profile);
    };
    fetchRecipient();
  }, [userId]);

  // STEP 6: Add E2E readiness check for current user
  useEffect(() => {
    if (!user?.id) return;
    let cancelled = false;
    ensureUserE2EReady(user.id).then(ready => {
      if (!cancelled) { e2eReadyRef.current = ready; setE2eReady(ready); }
    });
    return () => { cancelled = true; };
  }, [user?.id]);

  // Check recipient E2E readiness when recipient is loaded
  useEffect(() => {
    if (recipient) {
      const checkReady = async () => {
        const ready = await ensureUserE2EReady(recipient.id);
        setRecipientE2EReady(ready);
      };
      checkReady();
    } else {
      setRecipientE2EReady(null);
    }
  }, [recipient]);

  // Fetch celebrity profile when dealId is present and user is company
  useEffect(() => {
    if (!dealId || !deal || !user || deal.sender_id !== user.id) {
      setCelebrityProfile(null);
      return;
    }

    const fetchCelebrity = async () => {
      const { data } = await supabase
        .from('profiles')
        .select('id, username, display_name, avatar_url')
        .eq('id', deal.celebrity_id)
        .single();
      if (data) setCelebrityProfile(data as Profile);
    };
    fetchCelebrity();
  }, [dealId, deal, user]);

  // Fetch deal if dealId present (for URL-based deal)
  useEffect(() => {
    if (!dealId) return;
    const fetchDeal = async () => {
      const { data, error } = await supabase
        .from('deal_cards')
        .select('id, deal_type, company_name, budget_range, budget_cycle, timeline, details, website_url, exclusivity, deliverables, why_them, status, celebrity_id, sender_id, budget_currency')
        .eq('id', dealId)
        .single();
      if (!error && data) {
        setDeal(data as unknown as Deal);
      }
    };
    fetchDeal();
  }, [dealId]);

  // Fetch deal details for a given deal_id and cache it
  const fetchDealForMessage = useCallback(async (dealId: string): Promise<Deal | null> => {
    // Check cache first
    if (dealCache.has(dealId)) {
      return dealCache.get(dealId) || null;
    }

    try {
      const { data, error } = await supabase
        .from('deal_cards')
        .select('id, deal_type, company_name, budget_range, budget_cycle, timeline, details, website_url, exclusivity, deliverables, why_them, status, celebrity_id, sender_id, budget_currency')
        .eq('id', dealId)
        .single();

      if (!error && data) {
        const dealData = data as unknown as Deal;
        setDealCache(prev => new Map(prev).set(dealId, dealData));
        return dealData;
      }
    } catch (error) {
      console.error('Error fetching deal for message:', error);
    }
    return null;
  }, [dealCache]);

  // Infer deal from messages when no dealId in URL (for backward compatibility)
  useEffect(() => {
    if (dealId) return;
    if (messages.length === 0) return;

    const validUuid = (id: string) => /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(id);

    const inferDeal = async () => {
      const messageIds = messages.map(m => m.id).filter(validUuid);
      if (messageIds.length === 0) {
        setDeal(null);
        return;
      }

      const { data, error } = await supabase
        .from('deal_cards')
        .select('id, deal_type, company_name, budget_range, budget_cycle, timeline, details, website_url, exclusivity, deliverables, why_them, status, celebrity_id, sender_id, budget_currency')
        .in('message_id', messageIds)
        .eq('status', 'accepted')
        .order('created_at', { ascending: false })
        .limit(1);

      if (!error && data && data.length > 0) {
        setDeal(data[0] as unknown as Deal);
      }
    };

    inferDeal();
  }, [messages, dealId]);

  // Fetch all messages between current user and recipient (full thread)
  const loadMessages = useCallback(async () => {
    if (!user || !userId) return;
    // STEP 7: Guard - wait for E2E keys to be ready
    if (e2eReady !== true) return;

    setIsLoading(true);

    // Add 3-second timeout to prevent stuck loading
    const loadingTimeout = setTimeout(() => {
      if (isMountedRef.current) {
        console.warn('[ChatPage] loadMessages timeout after 15s, setting loading to false');
        setIsLoading(false);
      }
    }, 15000);

    try {
      // Build OR filter with managed_celebrity_id for manager role
      const baseOr = `and(sender_id.eq.${user.id},receiver_id.eq.${userId}),and(sender_id.eq.${userId},receiver_id.eq.${user.id})`;

      let query = supabase.from('messages').select('*').or(baseOr);

      // Only apply deal_id filter when dealId exists in the URL
      if (dealId) {
        query = (query as any).eq('deal_id', dealId);
      }

      const { data, error } = await query.order('created_at', { ascending: true }).limit(100);

      if (error) throw error;

      // Decrypt messages with individual try-catch to prevent blocking
      const decrypted = await Promise.all(((data as Message[]) || []).map(async (msg) => {
        // For own messages, check IndexedDB cache first
        if (msg.sender_id === user.id) {
          const cached = await getOwnMessagePlaintext(msg.id);
          console.log('[ChatPage] Own message cache check', { id: msg.id, found: !!cached });
          if (cached) {
            return { ...msg, content: cached };
          }
        }

        if (isEncryptedMessage(msg.content)) {
          try {
            let r = await decryptFromSender(msg.content, msg.sender_id, user.id);
            // Fallback for own messages: try receiver_id if sender_id didn't work
            if (!r.success && msg.receiver_id && msg.receiver_id !== msg.sender_id) {
              r = await decryptFromSender(msg.content, msg.receiver_id, user.id);
            }
            // r is the decryptFromSender result object
            if (r && typeof r === 'object' && r.success && r.plaintext) {
              return { ...msg, content: r.plaintext };
            }
            // Fallback for unexpected result
            return { ...msg, content: '🔒', _decryptionFailed: true };
          } catch (decryptError) {
            console.error('[ChatPage] Decryption failed for message:', msg.id, decryptError);
            return { ...msg, content: '🔒', _decryptionFailed: true };
          }
        }
        return msg;
      }));

      // FIX: After loading messages, if any message has managed_celebrity_id, fetch the celebrity profile for badge display
      const celebrityIds = new Set<string>();
      decrypted.forEach(msg => {
        if (msg.managed_celebrity_id) {
          celebrityIds.add(msg.managed_celebrity_id);
        }
      });

      for (const celebId of celebrityIds) {
        if (!managedCelebrityProfilesRef.current.has(celebId)) {
          await fetchManagedCelebrityProfile(celebId);
        }
      }

      if (isMountedRef.current) {
        setMessages(decrypted);
        clearTimeout(loadingTimeout);
        setIsLoading(false);

        // Mark as read
        const unreadIds = decrypted.filter(m => m.receiver_id === user.id && !m.is_read).map(m => m.id);
        if (unreadIds.length > 0) {
          await supabase.from('messages').update({ is_read: true }).in('id', unreadIds);
          // Show toast with count of unread messages
          if (unreadIds.length > 0) {
            toast.info(`${tLocal('لديك', 'You have')} ${unreadIds.length} ${tLocal('رسائل غير مقروءة', 'unread messages')}`);
          }
        }
      }
    } catch (error) {
      console.error('Error loading messages:', error);
      toast.error(t.dashboard.error);
      if (isMountedRef.current) {
        clearTimeout(loadingTimeout);
        setIsLoading(false);
      }
    }
  }, [user?.id, userId, dealId, isRTL, e2eReady]); // STEP 8: Add e2eReady to dependency array

  // Store ref for use in effects
  useEffect(() => {
    loadMessagesRef.current = loadMessages;
  }, [loadMessages]);

  useEffect(() => {
    loadMessages();
  }, [loadMessages]);

  // Realtime subscription - fixed for instant updates
  useEffect(() => {
    if (!user || !userId) return;

    const currentUser = user;
    const currentUserId = userId;
    const currentDealId = dealId;
    const currentDeal = dealRef.current;
    const currentRole = roleRef.current;
    const currentManagedCelebrityId = managedCelebrityIdRef.current;

    // Build filter for the conversation: messages between current user and userId
    const filter = `or(and(sender_id.eq.${currentUser.id},receiver_id.eq.${currentUserId}),and(sender_id.eq.${currentUserId},receiver_id.eq.${currentUser.id}))`;

    const channel = supabase
      .channel(`chat-${currentUser.id}-${currentUserId}-${currentDealId || 'all'}-${Date.now()}`)
      .on(
        'postgres_changes',
        {
          event: 'INSERT',
          schema: 'public',
          table: 'messages',
          filter,
        },
        async (payload) => {
          // STEP 9: Guard - wait for E2E keys to be ready before processing new messages
          if (e2eReadyRef.current !== true) return;

          const newMsg = payload.new as Message;
          if (!newMsg) return;

          // Additional filtering for deal_id if needed (done in JS since filter is limited)
          if (currentDealId && newMsg.deal_id !== currentDealId) return;
          if (!currentDealId && currentDeal && newMsg.deal_id !== currentDeal.id) return;

          // Check if message involves managed celebrity for managers
          if (currentRole === 'manager' && currentManagedCelebrityId) {
            const isManagedRelevant =
              (newMsg.sender_id === currentUser.id && newMsg.receiver_id === currentManagedCelebrityId) ||
              (newMsg.sender_id === currentManagedCelebrityId && newMsg.receiver_id === currentUser.id);
            const isDirectRelevant =
              (newMsg.sender_id === currentUser.id && newMsg.receiver_id === currentUserId) ||
              (newMsg.sender_id === currentUserId && newMsg.receiver_id === currentUser.id);
            if (!isManagedRelevant && !isDirectRelevant) return;
          }

          console.log('[ChatPage] Realtime INSERT received:', newMsg.id);

          // Optimistically append the new message immediately
          setMessages(prev => {
            // Avoid duplicates
            if (prev.some(m => m.id === newMsg.id)) return prev;

            // Decrypt if needed before adding
            const addMessage = async () => {
              let processedMsg = newMsg;
              if (isEncryptedMessage(newMsg.content)) {
                try {
                  const res = await decryptFromSender(newMsg.content, newMsg.sender_id, user.id);
                  if (res.success) {
                    processedMsg = { ...newMsg, content: res.plaintext };
                  } else {
                    // Try fallback with managed_celebrity_id
                    if (newMsg.managed_celebrity_id && newMsg.managed_celebrity_id !== newMsg.sender_id) {
                      const fallbackRes = await decryptFromSender(newMsg.content, newMsg.managed_celebrity_id, user.id);
                      if (fallbackRes.success) {
                        processedMsg = { ...newMsg, content: fallbackRes.plaintext, sender_id: newMsg.managed_celebrity_id };
                      } else {
                        processedMsg = { ...newMsg, content: '...', _decryptionFailed: true };
                      }
                    } else {
                      processedMsg = { ...newMsg, content: '...', _decryptionFailed: true };
                    }
                  }
                } catch {
                  processedMsg = { ...newMsg, content: '...', _decryptionFailed: true };
                }
              }
              // Also fetch managed celebrity profile if needed
              if (processedMsg.managed_celebrity_id && !managedCelebrityProfilesRef.current.has(processedMsg.managed_celebrity_id)) {
                await fetchManagedCelebrityProfile(processedMsg.managed_celebrity_id);
              }
              setMessages(prevMsgs => {
                if (prevMsgs.some(m => m.id === processedMsg.id)) return prevMsgs;
                return [...prevMsgs, processedMsg].sort((a, b) =>
                  new Date(a.created_at).getTime() - new Date(b.created_at).getTime()
                );
              });
            };

            // Fire and forget for decryption/profile fetch
            addMessage();

            // Return immediately with the raw message for instant UI update
            return [...prev, newMsg].sort((a, b) =>
              new Date(a.created_at).getTime() - new Date(b.created_at).getTime()
            );
          });

          // Show toast notification for incoming messages (not sent by current user)
          if (newMsg.sender_id !== currentUser.id) {
            // Get sender name
            let senderName = 'Someone';
            if (newMsg.sender_role === 'manager' && newMsg.managed_celebrity_id) {
              const celebProfile = managedCelebrityProfilesRef.current.get(newMsg.managed_celebrity_id);
              senderName = celebProfile?.display_name || tLocal('الوكيل', 'Agent');
            } else if (recipient) {
              senderName = recipient.display_name || recipient.username || 'Someone';
            }
            const preview = typeof newMsg.content === 'string' ? newMsg.content.substring(0, 40) : '';
            toast.success(`${senderName}: ${preview}...`);
            // Play sound
            try {
              resumeAudioContext();
            } catch (e) {
              // Ignore sound errors
            }
            // Update document title with unread count
            const unreadCount = messages.filter(m => m.receiver_id === currentUser.id && !m.is_read).length + 1;
            if (unreadCount > 0) {
              document.title = `(${unreadCount}) ${isRTL ? 'مباشر' : 'Directly'}`;
            }
          }

          // Also trigger a full reload for consistency (mark as read, etc.)
          if (loadMessagesRef.current) {
            await loadMessagesRef.current();
          }
        }
      )
      .on(
        'postgres_changes',
        {
          event: 'UPDATE',
          schema: 'public',
          table: 'deal_cards',
        },
        async (payload) => {
          const updatedDeal = payload.new as Deal;
          if (!updatedDeal) return;

          // Check if this deal involves the current user
          const isRelevant =
            updatedDeal.sender_id === currentUser.id ||
            updatedDeal.celebrity_id === currentUser.id ||
            (currentRole === 'manager' && currentManagedCelebrityId && updatedDeal.celebrity_id === currentManagedCelebrityId);

          if (!isRelevant) return;

          console.log('[ChatPage] Realtime: Deal updated', updatedDeal);

          // Show toast for status changes
          if (updatedDeal.status === 'accepted') {
            toast.info(tLocal('تم قبول عرضك', 'Your offer was accepted'));
          } else if (updatedDeal.status === 'declined') {
            toast.info(tLocal('تم رفض عرضك', 'Your offer was declined'));
          }

          // Refresh deal if it's the current deal
          if (currentDealId && updatedDeal.id === currentDealId) {
            setDeal(updatedDeal);
          }
        }
      )
      .subscribe((status) => {
        console.log('[ChatPage] Realtime subscription status:', status);
      });

    return () => {
      console.log('[ChatPage] Cleaning up realtime subscription');
      supabase.removeChannel(channel);
    };
  }, [user?.id, userId, dealId]);

  // Scroll to bottom
  useEffect(() => {
    if (scrollRef.current) {
      scrollRef.current.scrollTop = scrollRef.current.scrollHeight;
    }
  }, [messages]);

  // Refresh on window focus
  useEffect(() => {
    const handleFocus = () => {
      if (isMountedRef.current && user) {
        console.log('[ChatPage] Window focus, refreshing messages');
        loadMessages();
      }
    };

    window.addEventListener('focus', handleFocus);
    return () => window.removeEventListener('focus', handleFocus);
  }, [user, loadMessages]);

  const uploadMedia = async (file: File): Promise<{ url: string; type: string } | null> => {
    const { data: auth } = await supabase.auth.getUser();
    const ext = file.name.split('.').pop();
    const fileName = `${auth.user?.id}/${Date.now()}.${ext}`;
    const { error } = await supabase.storage.from('media-messages').upload(fileName, file);
    if (error) return null;
    const { data: urlData } = supabase.storage.from('media-messages').getPublicUrl(fileName);
    return { url: urlData.publicUrl, type: file.type.startsWith('video/') ? 'video' : 'image' };
  };

  const handleSend = async (text: string, voiceUrl?: string) => {
    console.log('[DIAG] handleSend called with text:', JSON.stringify(text), 'length:', text.length, 'charCodes:', [...text].map(c => c.charCodeAt(0)));
    if (!user || !userId || (!text.trim() && !voiceUrl && !mediaPreview)) return;
console.log('[DIAG] 1. passed early return check');
    // Guard: manager must have a managed celebrity selected
    if (role === 'manager' && !managedCelebrityId) {
      toast.error(t.dashboard.selectTalent);
      setIsSending(false);
      return;
    }
console.log('[DIAG] 1b. recipientE2EReady:', recipientE2EReady, 'userId:', userId);
    // Early check: recipient must have E2E keys
    if (recipientE2EReady === false) {
      toast.error(
        isRTL
          ? 'Le destinataire n\'a pas encore configuré le chiffrement. Il doit se connecter une fois pour initialiser ses clés.'
          : 'Recipient has not set up encryption yet. They need to log in once to initialize their end-to-end encryption.',
        { duration: 7000 }
      );
      setIsSending(false);
      return;
    }

    // Resume audio context on user interaction
    resumeAudioContext();

    setIsSending(true);

    // RELAXED VALIDATION: If dealId is present in URL or message has deal_id, allow sending regardless of deal status
    let hasDeal = false;
    let foundDeal: Deal | null = null;

    if (dealId) {
      hasDeal = true;
      if (!deal) {
        const { data: dealData } = await supabase
          .from('deal_cards')
          .select('id, deal_type, company_name, budget_range, budget_cycle, timeline, details, website_url, exclusivity, deliverables, why_them, status, celebrity_id, sender_id, budget_currency')
          .eq('id', dealId)
          .single();
        if (dealData) {
          foundDeal = dealData as unknown as Deal;
          setDeal(foundDeal);
        }
      } else {
        foundDeal = deal;
      }
    } else {
      const validMessageIds = messages
        .map(m => m.id)
        .filter(id => /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(id));

      if (validMessageIds.length > 0) {
        const { data: dealFromMessage } = await supabase
          .from('deal_cards')
          .select('id, deal_type, company_name, budget_range, budget_cycle, timeline, details, website_url, exclusivity, deliverables, why_them, status, celebrity_id, sender_id, budget_currency')
          .in('message_id', validMessageIds)
          .eq('status', 'accepted')
          .order('created_at', { ascending: false })
          .limit(1)
          .maybeSingle();

        if (dealFromMessage) {
          hasDeal = true;
          foundDeal = dealFromMessage as unknown as Deal;
          setDeal(foundDeal);
        }
      }

      if (!hasDeal) {
        const managedCelebId = managedCelebrityId || '00000000-0000-0000-0000-000000000000';

        const { data: acceptedDeal } = await supabase
          .from('deal_cards')
          .select('id, deal_type, company_name, budget_range, budget_cycle, timeline, details, website_url, exclusivity, deliverables, why_them, status, celebrity_id, sender_id, budget_currency')
          .eq('status', 'accepted')
          .not('message_id', 'is', null)
          .or(`and(sender_id.eq.${user.id},celebrity_id.eq.${userId}),and(sender_id.eq.${userId},celebrity_id.eq.${user.id}),and(sender_id.eq.${userId},celebrity_id.eq.${managedCelebId})`)
          .order('created_at', { ascending: false })
          .limit(1)
          .maybeSingle();

        if (acceptedDeal) {
          hasDeal = true;
          foundDeal = acceptedDeal as unknown as Deal;
          setDeal(foundDeal);
        }
      }
    }

    // Always use 'work' category
    const category = 'work';

    // Conversation root logic
    let parentId: string | null = null;

    const senderIds = [user.id, userId];
    const receiverIds = [user.id, userId];

    let rootQuery = supabase
      .from('messages')
      .select('id')
      .is('parent_id', null)
      .eq('category', 'work')
      .or(
        senderIds.map(sid =>
          receiverIds.map(rid => `and(sender_id.eq.${sid},receiver_id.eq.${rid})`).join(',')
        ).join(',')
      );

    const effectiveDealId = dealId || foundDeal?.id;
    if (effectiveDealId) {
      rootQuery = (rootQuery as any).eq('deal_id', effectiveDealId);
    }

    const { data: rootMsg } = await rootQuery
      .order('created_at', { ascending: true })
      .limit(1)
      .maybeSingle();

    if (rootMsg) {
      parentId = rootMsg.id;
    }

    try {
      let mediaUrl: string | null = null;
      let mediaType: string | null = null;

      if (mediaPreview) {
        const result = await uploadMedia(mediaPreview.file);
        if (result) { mediaUrl = result.url; mediaType = result.type; }
        URL.revokeObjectURL(mediaPreview.url);
        setMediaPreview(null);
      }

      const contentToSend = text || (mediaType === 'video' ? '🎥' : mediaType === 'image' ? '📷' : '🎤');

      // STEP 4: Auto-recover missing local keys before encryption
      let