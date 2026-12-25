import {
  AlignLeft, Cookie, Dumbbell, Scale, UtensilsCrossed, ArrowDown, ArrowLeftRight, ArrowUp, Award, Bell, BellOff, Bookmark, Briefcase, Building2, CirclePause, DoorOpen, CircleX, FileUser, Globe, Kanban, Laptop, Link, MapPin, MessagesSquare, Presentation, Send, Star, Users, ChartColumn, ChartPie, Coins, Delete, ReceiptText, Tag, Target, CalendarArrowUp,
  CalendarClock, CalendarDays, CalendarX, Check, ChevronDown, ChevronLeft, ChevronRight, CircleAlert,
  CircleCheckBig, Clock, CodeXml, Copy, Download, Ellipsis, ExternalLink, FileText, Flag, FlagTriangleRight, Flame, Folder,
  FolderPlus, Forward, Image, Info, Layers, LayoutDashboard, ListTodo, LogOut, MessageCircle, Mic, Minus, Moon, Music, Newspaper, NotebookPen,
  Palette, Paperclip, Pencil, Plus, Repeat, Reply, RotateCw, Search, SendHorizontal, Settings,
  Pin, PinOff, Printer,
  ShieldCheck, Shuffle, SlidersHorizontal, Smile, SquareSlash, Sticker, Sun, SunMoon, Sunrise,
  Sunset, Trash2, TriangleAlert, Undo2, Unlink, Upload, User, Video, Volume2, Wallet, X,
} from "lucide-react";
import type { LucideIcon } from "lucide-react";

const icon = (Shape: LucideIcon) => () => <Shape size={20} strokeWidth={1.8} aria-hidden="true" />;

export const ChatIcon = icon(MessageCircle);
export const FitnessIcon = icon(Dumbbell);
export const ScaleIcon = icon(Scale);
export const SnackIcon = icon(Cookie);
export const BreakfastIcon = icon(Sunrise);
export const DinnerIcon = icon(Moon);
export const MealIcon = icon(UtensilsCrossed);
export const AwardIcon = icon(Award);
export const BookmarkIcon = icon(Bookmark);
export const BriefcaseIcon = icon(Briefcase);
export const BoardIcon = icon(Kanban);
export const SavedIcon = icon(Bookmark);
export const AppliedIcon = icon(Send);
export const TestIcon = icon(Laptop);
export const InterviewIcon = icon(MessagesSquare);
export const OfferIcon = icon(Award);
export const RejectedIcon = icon(CircleX);
export const WithdrawnIcon = icon(CirclePause);
export const TalkIcon = icon(Presentation);
export const CompanyIcon = icon(Building2);
export const WebsiteIcon = icon(Globe);
export const LinkIcon = icon(Link);
export const PlaceIcon = icon(MapPin);
export const PortalIcon = icon(DoorOpen);
export const ResumeIcon = icon(FileUser);
export const StarIcon = icon(Star);
export const PeopleIcon = icon(Users);
export const NewsIcon = icon(Newspaper);
export const DashboardIcon = icon(LayoutDashboard);
export const PinIcon = icon(Pin);
export const UnpinIcon = icon(PinOff);
export const PrintIcon = icon(Printer);
export const HabitsIcon = icon(Flame);
export const NotebookIcon = icon(NotebookPen);
export const WalletIcon = icon(Wallet);
export const TasksIcon = icon(ListTodo);
export const MinusIcon = icon(Minus);
export const PlusIcon = icon(Plus);
export const BackIcon = icon(ChevronLeft);
export const ForwardIcon = icon(ChevronRight);
export const BellIcon = icon(Bell);
export const PieIcon = icon(ChartPie);
export const TargetIcon = icon(Target);
export const ListIcon = icon(ReceiptText);
export const TagIcon = icon(Tag);
export const CoinsIcon = icon(Coins);
export const TrendIcon = icon(ChartColumn);
export const EraseIcon = icon(Delete);
export const PersonIcon = icon(User);
export const RepeatIcon = icon(Repeat);
export const CalendarIcon = icon(CalendarDays);
export const LogoutIcon = icon(LogOut);
export const SendIcon = icon(SendHorizontal);
export const DownIcon = icon(ArrowDown);
export const ExpandIcon = icon(ChevronDown);
export const AttachIcon = icon(Paperclip);
export const SmileIcon = icon(Smile);
export const MicIcon = icon(Mic);
export const CloseIcon = icon(X);
export const ReplyIcon = icon(Reply);
export const MoreIcon = icon(Ellipsis);
export const SearchIcon = icon(Search);
export const FileIcon = icon(FileText);
export const DownloadIcon = icon(Download);
export const CopyIcon = icon(Copy);
export const EditIcon = icon(Pencil);
export const TrashIcon = icon(Trash2);
export const CheckIcon = icon(Check);
export const ClockIcon = icon(Clock);
export const EndIcon = icon(FlagTriangleRight);
export const FlagIcon = icon(Flag);
export const FolderIcon = icon(Folder);
export const FolderPlusIcon = icon(FolderPlus);
export const NotesIcon = icon(AlignLeft);
export const SunIcon = icon(Sun);
export const SunriseIcon = icon(Sunrise);
export const SunsetIcon = icon(Sunset);
export const MoonIcon = icon(Moon);
export const NextWeekIcon = icon(CalendarArrowUp);
export const NoDateIcon = icon(CalendarX);
export const UpcomingIcon = icon(CalendarClock);
export const AllIcon = icon(Layers);
export const DoneIcon = icon(CircleCheckBig);
export const OverdueIcon = icon(CircleAlert);
export const UndoIcon = icon(Undo2);
export const OptionsIcon = icon(SlidersHorizontal);
export const SoundIcon = icon(Volume2);
export const SwapIcon = icon(ArrowLeftRight);
export const UnlinkIcon = icon(Unlink);
export const BellOffIcon = icon(BellOff);
export const SlashIcon = icon(SquareSlash);
export const OlderIcon = icon(ArrowUp);
export const LinkOutIcon = icon(ExternalLink);
export const ForwardedIcon = icon(Forward);
export const RetryIcon = icon(RotateCw);
export const WarningIcon = icon(TriangleAlert);
export const UploadIcon = icon(Upload);
export const ImageIcon = icon(Image);
export const VideoIcon = icon(Video);
export const MusicIcon = icon(Music);
export const StickerIcon = icon(Sticker);
export const InfoIcon = icon(Info);
export const SettingsIcon = icon(Settings);
export const PaletteIcon = icon(Palette);
export const ShuffleIcon = icon(Shuffle);
export const ShieldIcon = icon(ShieldCheck);
export const CodeIcon = icon(CodeXml);
export const AutoIcon = icon(SunMoon);

/** One tick for sent, two overlapping ticks for read. */
export const TicksIcon = ({ double }: { double: boolean }) => (
  <svg width={double ? 17 : 12} height="11" viewBox={double ? "0 0 17 11" : "0 0 12 11"} fill="none"
    stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
    <path d="m1 6 3 3.5L10.5 1.5" />
    {double && <path d="m8 8.5 1 1L15.5 1.5" />}
  </svg>
);
const Solid = ({ d }: { d: string }) => (
  <svg width="20" height="20" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d={d} /></svg>
);
export const PlayIcon = () => <Solid d="M8 5.6v12.8a1 1 0 0 0 1.5.9l10.4-6.4a1 1 0 0 0 0-1.8L9.5 4.7A1 1 0 0 0 8 5.6Z" />;
export const PauseIcon = () => <Solid d="M7 5h3.5v14H7zM13.5 5H17v14h-3.5z" />;
/** Google's own mark, in its required colours. */
export const GoogleIcon = () => (
  <svg width="20" height="20" viewBox="0 0 48 48" aria-hidden="true">
    <path fill="#EA4335" d="M24 9.5c3.54 0 6.71 1.22 9.21 3.6l6.85-6.85C35.9 2.38 30.47 0 24 0 14.62 0 6.51 5.38 2.56 13.22l7.98 6.19C12.43 13.72 17.74 9.5 24 9.5z" />
    <path fill="#4285F4" d="M46.98 24.55c0-1.57-.15-3.09-.38-4.55H24v9.02h12.94c-.58 2.96-2.26 5.48-4.78 7.18l7.73 6c4.51-4.18 7.09-10.36 7.09-17.65z" />
    <path fill="#FBBC05" d="M10.53 28.59c-.48-1.45-.76-2.99-.76-4.59s.27-3.14.76-4.59l-7.98-6.19C.92 16.46 0 20.12 0 24c0 3.88.920 7.54 2.56 10.78l7.97-6.19z" />
    <path fill="#34A853" d="M24 48c6.48 0 11.93-2.13 15.89-5.81l-7.73-6c-2.15 1.45-4.92 2.3-8.16 2.3-6.26 0-11.57-4.22-13.47-9.91l-7.98 6.19C6.51 42.62 14.62 48 24 48z" />
  </svg>
);
