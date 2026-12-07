import { useState, useEffect, useRef, useCallback, useMemo } from 'react';
import { useNavigate } from 'react-router-dom';
import { useAuth } from '@/hooks/useAuth';
import { useRole } from '@/hooks/useRole.tsx';
import { useLanguage } from '@/i18n/LanguageContext';
import { supabase } from '@/integrations/supabase/client';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Textarea } from '@/components/ui/textarea';
import { Avatar, AvatarFallback, AvatarImage } from '@/components/ui/avatar';
import { BottomNavigation } from '@/components/BottomNavigation';
import { InboxSection } from '@/components/InboxSection';
import { useTheme } from '@/hooks/useTheme';
import { toast } from 'sonner';
import { 
  Loader2, 
  Briefcase, 
  Check, 
  X, 
  MessageCircle, 
  User, 
  Send,
  Sun,
  Moon,
  MessageSquare,
  CheckCheck,
  XCircle,
  Clock,
  ArrowRight,
  ShieldCheck
} from 'lucide-react';
import { cn } from '@/lib/utils';
import { DealCardInline } from '@/components/deals/DealCardInline';
import MessageComposer from '@/components/messaging/MessageComposer';
import { initE2EKeys, ensureUserE2EReady, decryptFromSender, getOwnMessagePlaintext, isEncryptedMessage, encryptForRecipient } from '@/utils/e2eManager';
import { LanguageSwitcher } from '@/components/ui/LanguageSwitcher';
import { useQuery, useMutation, useQueryClient, keepPreviousData } from '@tanstack/react-query';
import { getStoredKeysSecure } from '@/utils/encryption';

let lastVerifiedUserId: string | null = null;

interface Deal {
  id: string;
  sender_id: string | null;
  celebrity_id: string | null;
  company_name: string | null;
  website_url: string | null;
  budget_range: string | null;
  budget_cycle: string | null;
  deal_type: string | null;
  details: string | null;
  deliverables: string | null;
  timeline: string | null;
  exclusivity: string | null;
  why_them: string | null;
  status: 'pending' | 'accepted' | 'declined' | 'completed' | 'countered';
  created_at: string;
  updated_at: string;
  message_id: string | null;
  golden_hour: boolean;
  golden_hour_expires_at: string | null;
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
  deal_status?: string | null;
}

interface Conversation {
  id: string;
  user_id: string;
  display_name: string;
  username: string;
  avatar_url: string | null;
  last_message: string;
  last_message_time: string;
  unread_count: number;
  deal_id: string | null;
  category: string;
  sender_role?: string | null;
  deal_status?: string | null;
}

export default function Dashboard() {
  const { user, loading: authLoading } = useAuth();
  const { role, managedCelebrityId, managedCelebrities, switchCelebrity, switching } = useRole();
  const { isRTL, t } = useLanguage();
  const { theme, toggleTheme } = useTheme();
  const navigate = useNavigate();
  
  const [pendingDeals, setPendingDeals] = useState<Deal[]>([]);
  const [conversations, setConversations] = useState<Conversation[]>([]);
  const [isLoadingDeals, setIsLoadingDeals] = useState(true);
  const [isLoadingMessages, setIsLoadingMessages] = useState(true);
  const [askTalentDeal, setAskTalentDeal] = useState<Deal | null>(null);
  const [askTalentQuestion, setAskTalentQuestion] = useState('');
  const [isSubmittingAsk, setIsSubmittingAsk] = useState(false);
  const [isProcessing, setIsProcessing] = useState(false);
  const [showDealDetails, setShowDealDetails] = useState<Record<string, boolean>>({});
  const [showDealQuestion, setShowDealQuestion] = useState<string | null>(null);
  const [selectedDealForQuestion, setSelectedDealForQuestion] = useState<Deal | null>(null);
  const [unreadTotal, setUnreadTotal] = useState(0);
  const isMountedRef = useRef(true);
  const fetchConversationsRef = useRef<((celebIdOverride?: string | null) => Promise<any>) | undefined>(undefined);
  const fetchPendingDealsRef = useRef<((celebIdOverride?: string | null) => Promise<any>) | undefined>(undefined);
  const fetchConversationsTimeoutRef = useRef<NodeJS.Timeout | null>(null);
  const decryptedCacheRef = useRef<Map<string, string>>(new Map());
  const roleRef = useRef(role);
  const retryTimeoutsRef = useRef<Set<NodeJS.Timeout>>(new Set());
  const queryClient = useQueryClient();
  const lastHandledCelebRef = useRef<string | null>(null);

  useEffect(() => {
    roleRef.current = role;
  }, [role]);

  useEffect(() => {
    let mounted = true;

    const initializeE2EKeys = async () => {
      if (!user) return;
      if (lastVerifiedUserId === user.id) return;
      try {
        const hasKeys = await Promise.race([
          ensureUserE2EReady(user.id),
          new Promise<boolean>((_, reject) => 
            setTimeout(() => reject(new Error('E2E initialization timeout')), 10000)
          )
        ]);
        if (!hasKeys) {
          await initE2EKeys(user.id);
        }
        lastVerifiedUserId = user.id;
      } catch (error) {
        console.error('[Dashboard] Failed to initialize E2E keys', error);
      }
    };

    const runDeferred = () => {
      if (mounted && user) {
        initializeE2EKeys();
      }
    };

    if (typeof requestIdleCallback !== 'undefined') {
      requestIdleCallback(runDeferred, { timeout: 2000 });
    } else {
      setTimeout(runDeferred, 0);
    }

    const handleFocus = () => {
      if (mounted && user) {
        initializeE2EKeys();
      }
    };

    window.addEventListener('focus', handleFocus);
    return () => {
      mounted = false;
      window.removeEventListener('focus', handleFocus);
    };
  }, [user]);

  const resolveDisplayContent = useCallback(async (
    msgContent: string,
    senderId: string,
    receiverId: string,
    messageId: string,
    currentUserId: string,
    managedCelebrityId: string | null
  ): Promise<string> => {
    if (typeof msgContent !== 'string') return '';
    if (!isEncryptedMessage(msgContent)) return msgContent;
    if (decryptedCacheRef.current.has(messageId)) {
      return decryptedCacheRef.current.get(messageId)!;
    }
    try {
      if (senderId === currentUserId) {
        const ownPlaintext = await getOwnMessagePlaintext(messageId);
        if (ownPlaintext) {
          decryptedCacheRef.current.set(messageId, ownPlaintext);
          return ownPlaintext;
        }
        if (receiverId) {
          const decrypted = await decryptFromSender(msgContent, receiverId, currentUserId);
          if (decrypted.success && decrypted.plaintext) {
            decryptedCacheRef.current.set(messageId, decrypted.plaintext);
            return decrypted.plaintext;
          }
        }
      }
      const decrypted = await decryptFromSender(msgContent, senderId, currentUserId);
      if (decrypted.success && decrypted.plaintext) {
        decryptedCacheRef.current.set(messageId, decrypted.plaintext);
        return decrypted.plaintext;
      }
      if (managedCelebrityId && managedCelebrityId !== senderId) {
        const decrypted2 = await decryptFromSender(msgContent, managedCelebrityId, currentUserId);
        if (decrypted2.success && decrypted2.plaintext) {
          decryptedCacheRef.current.set(messageId, decrypted2.plaintext);
          return decrypted2.plaintext;
        }
      }
    } catch (e) {
      console.warn('[Dashboard] Decryption failed for message:', messageId, e);
    }
    const timeoutId = setTimeout(() => {
      retryTimeoutsRef.current.delete(timeoutId);
      resolveDisplayContent(msgContent, senderId, receiverId, messageId, currentUserId, managedCelebrityId).then(fresh => {
        if (fresh && fresh !== '...' && fresh !== '🔒') {
          decryptedCacheRef.current.set(messageId, fresh);
          setConversations(prev => prev.map(c => c.last_message === '...' ? { ...c, last_message: fresh } : c));
        }
      });
    }, 5000);
    retryTimeoutsRef.current.add(timeoutId);
    return '...';
  }, []);

  const fetchPendingDeals = useCallback(async (celebIdOverride?: string | null) => {
    if (!user) return;
    const celebId = celebIdOverride !== undefined ? celebIdOverride : managedCelebrityId;
    if (roleRef.current === 'manager' && !celebId) {
      if (isMountedRef.current && celebIdOverride === undefined) {
        setPendingDeals([]);
        setIsLoadingDeals(false);
      }
      return;
    }
    try {
      const query = supabase.from('deal_cards').select('*').eq('status', 'pending');
      if (roleRef.current === 'manager' && celebId) {
        query.eq('celebrity_id', celebId);
      } else if (roleRef.current === 'sender') {
        query.eq('sender_id', user.id);
      } else {
        query.eq('celebrity_id', user.id);
      }
      const { data, error } = await query.order('created_at', { ascending: false });
      if (error) throw error;
      if (isMountedRef.current && celebIdOverride === undefined) {
        setPendingDeals(data as Deal[] || []);
        setIsLoadingDeals(false);
      }
      return data as Deal[] || [];
    } catch (error) {
      console.error('Error fetching pending deals:', error);
      if (isMountedRef.current && celebIdOverride === undefined) {
        setIsLoadingDeals(false);
      }
      throw error;
    }
  }, [user?.id, managedCelebrityId]);

  const fetchConversations = useCallback(async (celebIdOverride?: string | null) => {
    if (!user) return;
    const celebId = celebIdOverride !== undefined ? celebIdOverride : managedCelebrityId;
    if (roleRef.current === 'manager' && !celebId) {
      if (isMountedRef.current && celebIdOverride === undefined) {
        setConversations([]);
        setIsLoadingMessages(false);
      }
      return;
    }
    try {
      const currentUserId = user.id;
      let query = supabase
        .from('messages')
        .select('id, sender_id, receiver_id, content, created_at, is_read, category, deal_id, sender_role, managed_celebrity_id, deal_cards!messages_deal_id_fkey(status)')
        .eq('category', 'work')
        .not('deal_cards.status', 'eq', 'declined')
        .order('created_at', { ascending: false })
        .limit(200);
      if (roleRef.current === 'manager' && celebId) {
        query = query.or(`and(sender_id.eq.${user.id},managed_celebrity_id.eq.${celebId}),and(receiver_id.eq.${user.id},sender_id.eq.${celebId})`);
      } else {
        query = query.or(`receiver_id.eq.${user.id},sender_id.eq.${user.id}`);
      }
      const { data, error } = await query;
      if (error) throw error;
      const messages = (data as any[]) || [];
      const resolvedMap = new Map<string, string>();
      await Promise.all(messages.map(async (msg) => {
        const r = await Promise.race([
          resolveDisplayContent(msg.content || '', msg.sender_id, msg.receiver_id, msg.id, currentUserId, celebId || null),
          new Promise<string>((resolve) => setTimeout(() => resolve('🔒'), 500))
        ]);
        resolvedMap.set(msg.id, r);
      }));
      const otherUserIds = new Set<string>();
      for (const msg of messages) {
        const otherUserId = msg.sender_id === currentUserId ? msg.receiver_id : msg.sender_id;
        if (otherUserId) otherUserIds.add(otherUserId);
      }
      const profilesMap = new Map<string, any>();
      if (otherUserIds.size > 0) {
        const { data: profiles, error: profilesError } = await supabase
          .from('profiles')
          .select('id, display_name, username, avatar_url')
          .in('id', Array.from(otherUserIds));
        if (!profilesError && profiles) {
          for (const profile of profiles) profilesMap.set(profile.id, profile);
        }
      }
      const conversationsMap = new Map<string, Conversation>();
      for (const msg of messages) {
        const otherUserId = msg.sender_id === currentUserId ? msg.receiver_id : msg.sender_id;
        if (!otherUserId) continue;
        const convId = msg.deal_id || otherUserId;
        if (!conversationsMap.has(convId)) {
          const profile = profilesMap.get(otherUserId);
          const dealStatus = msg.deal_cards?.status || msg.deal_status || null;
          conversationsMap.set(convId, {
            id: convId,
            user_id: otherUserId,
            display_name: profile?.display_name || profile?.username || 'مستخدم',
            username: profile?.username || '',
            avatar_url: profile?.avatar_url || null,
            last_message: resolvedMap.get(msg.id) || '',
            last_message_time: msg.created_at,
            unread_count: msg.is_read ? 0 : 1,
            deal_id: msg.deal_id || null,
            category: msg.category || 'work',
            sender_role: msg.sender_role || null,
            deal_status: dealStatus
          });
        } else {
          const existing = conversationsMap.get(convId)!;
          if (new Date(msg.created_at) > new Date(existing.last_message_time)) {
            existing.last_message = resolvedMap.get(msg.id) || '';
            existing.last_message_time = msg.created_at;
            existing.sender_role = msg.sender_role || null;
            const dealStatus = msg.deal_cards?.status || msg.deal_status || null;
            existing.deal_status = dealStatus;
          }
          if (!msg.is_read && msg.receiver_id === currentUserId) {
            existing.unread_count += 1;
          }
        }
      }
      const conversationsList = Array.from(conversationsMap.values())
        .sort((a, b) => new Date(b.last_message_time).getTime() - new Date(a.last_message_time).getTime());
      if (isMountedRef.current && celebIdOverride === undefined) {
        setConversations(conversationsList);
        setIsLoadingMessages(false);
      }
      return conversationsList;
    } catch (error) {
      console.error('Error fetching conversations:', error);
      if (isMountedRef.current && celebIdOverride === undefined) {
        setIsLoadingMessages(false);
      }
      throw error;
    }
  }, [user?.id, managedCelebrityId, resolveDisplayContent]);

  const { data: conversationsFromQuery, isLoading: isLoadingConversations } = useQuery({
    queryKey: ['conversations', user?.id, managedCelebrityId],
    queryFn: () => fetchConversations(),
    staleTime: 5 * 60 * 1000,
    gcTime: 30 * 60 * 1000,
    refetchOnWindowFocus: false,
    enabled: !!user && !(roleRef.current === 'manager' && !managedCelebrityId)
  });

  useEffect(() => {
    if (conversationsFromQuery) {
      setConversations(conversationsFromQuery);
      setIsLoadingMessages(false);
    }
  }, [conversationsFromQuery]);

  const { data: pendingDealsFromQuery, isLoading: isLoadingPendingFromQuery } = useQuery({
    queryKey: ['pendingDeals', user?.id, managedCelebrityId],
    queryFn: () => fetchPendingDeals(),
    staleTime: 5 * 60 * 1000,
    gcTime: 30 * 60 * 1000,
    refetchOnWindowFocus: false,
    enabled: !!user
  });

  useEffect(() => {
    if (pendingDealsFromQuery) {
      setPendingDeals(pendingDealsFromQuery);
      setIsLoadingDeals(false);
    }
  }, [pendingDealsFromQuery]);

  useEffect(() => {
    fetchConversationsRef.current = fetchConversations;
  }, [fetchConversations]);

  useEffect(() => {
    fetchPendingDealsRef.current = fetchPendingDeals;
  }, [fetchPendingDeals]);

  useEffect(() => {
    if (role !== 'manager' || !user?.id || managedCelebrities.length === 0) return;
    managedCelebrities.forEach((celeb) => {
      queryClient.prefetchQuery({
        queryKey: ['conversations', user.id, celeb.id],
        queryFn: () => fetchConversations(celeb.id),
        staleTime: 60_000
      });
      queryClient.prefetchQuery({
        queryKey: ['pendingDeals', user.id, celeb.id],
        queryFn: () => fetchPendingDeals(celeb.id),
        staleTime: 60_000
      });
    });
  }, [managedCelebrities, user?.id, role, fetchConversations, fetchPendingDeals, queryClient]);

  useEffect(() => {
    const total = conversations.reduce((sum, conv) => sum + (conv.unread_count || 0), 0);
    setUnreadTotal(total);
    if (total > 0) {
      document.title = `(${total}) ${isRTL ? 'مباشر' : 'Directly'}`;
    } else {
      document.title = isRTL ? 'مباشر' : 'Directly';
    }
  }, [conversations, isRTL]);

  const handleInterested = async (dealId: string) => {
    if (!user) return;
    setIsProcessing(true);
    try {
      const { data: deal, error: dealError } = await supabase
        .from('deal_cards')
        .select('*')
        .eq('id', dealId)
        .single();
      if (dealError) throw dealError;
      const celebrityId = managedCelebrityId || deal.celebrity_id;
      if (!celebrityId) throw new Error('No celebrity selected');
      const senderIdForConversation = roleRef.current === 'manager' && managedCelebrityId ? user.id : celebrityId;
      const acceptorName = (user as any).display_name || (roleRef.current === 'manager' ? 'Agent' : 'Talent');
      const acceptorRole = roleRef.current === 'manager' ? 'manager' : 'celebrity';
      const acceptanceMessage = JSON.stringify({
        type: 'offer_accepted',
        dealId: dealId,
        acceptorName: acceptorName,
        acceptorRole: acceptorRole
      });
      const { error: msgError } = await supabase
        .from('messages')
        .insert({
          sender_id: senderIdForConversation,
          receiver_id: deal.sender_id,
          deal_id: dealId,
          content: acceptanceMessage,
          category: 'work',
          sender_role: roleRef.current === 'manager' ? 'manager' : 'celebrity',
          managed_celebrity_id: roleRef.current === 'manager' ? managedCelebrityId : null
        } as any);
      if (msgError) throw msgError;
      const { error: updateError } = await supabase
        .from('deal_cards')
        .update({
          status: 'accepted',
          updated_at: new Date().toISOString(),
        })
        .eq('id', dealId);
      if (updateError) throw updateError;
      if (roleRef.current === 'manager') {
        toast.success(isRTL ? 'تم قبول العرض للموهبة التي تديرها' : 'Offer accepted for talent you manage');
      } else if (roleRef.current === 'sender') {
        toast.success(isRTL ? 'تم تحديث حالة عرضك' : 'Your offer status updated');
      } else {
        toast.success(isRTL ? 'تم قبول العرض' : 'Offer accepted');
      }
      await fetchPendingDeals();
    } catch (error: any) {
      console.error('Error accepting deal:', error);
      toast.error(t.dashboard.acceptFailed + ': ' + (error.message || ''));
    } finally {
      setIsProcessing(false);
    }
  };

  const handleReject = async (dealId: string) => {
    if (!user) return;
    setIsProcessing(true);
    try {
      const { data: deal, error: dealError } = await supabase
        .from('deal_cards')
        .select('*')
        .eq('id', dealId)
        .single();
      if (dealError) throw dealError;
      const celebrityId = managedCelebrityId || deal.celebrity_id;
      if (!celebrityId) throw new Error('No celebrity selected');
      const { error: updateError } = await supabase
        .from('deal_cards')
        .update({
          status: 'declined',
          updated_at: new Date().toISOString()
        })
        .eq('id', dealId);
      if (updateError) throw updateError;
      if (roleRef.current === 'manager') {
        toast.success(isRTL ? 'تم رفض العرض للموهبة التي تديرها' : 'Offer declined for talent you manage');
      } else if (roleRef.current === 'sender') {
        toast.success(isRTL ? 'تم تحديث حالة عرضك' : 'Your offer status updated');
      } else {
        toast.success(isRTL ? 'تم رفض العرض' : 'Offer declined');
      }
      await fetchPendingDeals();
    } catch (error: any) {
      console.error('Error rejecting deal:', error);
      toast.error(t.dashboard.rejectFailed + ': ' + (error.message || ''));
    } finally {
      setIsProcessing(false);
    }
  };

  const handleAskTalentSubmit = async () => {
    if (!user || !askTalentDeal) return;
    const question = askTalentQuestion.trim();
    if (!question) {
      toast.error(t.dashboard.writeQuestion);
      return;
    }
    setIsSubmittingAsk(true);
    try {
      const celebrityId = managedCelebrityId || askTalentDeal.celebrity_id;
      if (!celebrityId) throw new Error('No celebrity selected');
      let localKeys = await getStoredKeysSecure(user.id);
      if (!localKeys && user) {
        await initE2EKeys(user.id);
      }
      let contentToSend = question;
      const enc = await encryptForRecipient(question, celebrityId, user.id);
      if (enc.success) {
        contentToSend = enc.payload;
      } else {
        console.warn('[Dashboard] Encryption failed for Ask Talent question:', (enc as any).reason);
      }
      const { error: msgError } = await supabase
        .from('messages')
        .insert({
          sender_id: user.id,
          receiver_id: celebrityId,
          deal_id: askTalentDeal.id,
          content: contentToSend,
          category: 'work',
          sender_role: 'manager',
          managed_celebrity_id: managedCelebrityId
        } as any);
      if (msgError) throw msgError;
      if (roleRef.current === 'manager') {
        toast.success(isRTL ? 'تم إرسال السؤال للموهبة التي تديرها' : 'Question sent to talent you manage');
      } else {
        toast.success(isRTL ? 'تم إرسال السؤال' : 'Question sent');
      }