// Ikon diekspor langsung dari Figma (frame "Icons", node 124:4) ke src/assets/icons/figma.
// Hanya ikon yang tidak ada di Figma (download, eye-off, sparkles) yang masih memakai lucide.
import IconAccessTime from '~icons/figma/access-time'
import IconAccountBox from '~icons/figma/account-box'
import IconAdd from '~icons/figma/add'
import IconArrowForward from '~icons/figma/arrow-forward'
import IconCalendar from '~icons/figma/calendar'
import IconChevronDown from '~icons/figma/chevron-down'
import IconChevronLeft from '~icons/figma/chevron-left'
import IconChevronRight from '~icons/figma/chevron-right'
import IconChevronUp from '~icons/figma/chevron-up'
import IconCircleAdd from '~icons/figma/circle-add'
import IconClose from '~icons/figma/close'
import IconCut from '~icons/figma/cut'
import IconDashboard from '~icons/figma/dashboard'
import IconDataTable from '~icons/figma/data-table'
import IconDelete from '~icons/figma/delete'
import IconErrorOutline from '~icons/figma/error-outline'
import IconPlayCircle from '~icons/figma/play-circle'
import IconHistory from '~icons/figma/history'
import IconLink from '~icons/figma/link'
import IconNotes from '~icons/figma/notes'
import IconSynchronize from '~icons/figma/synchronize'
import IconClockLoader from '~icons/figma/clock-loader-20'
import IconCancel from '~icons/figma/cancel'
import IconContentCopy from '~icons/figma/content-copy'
import IconDiscount from '~icons/figma/discount'
import IconDocument from '~icons/figma/document'
import IconDone from '~icons/figma/done'
import IconEdit from '~icons/figma/edit'
import IconEyesOpen from '~icons/figma/eyes-open'
import IconFilterList from '~icons/figma/filter-list'
import IconFinance from '~icons/figma/finance'
import IconFolder from '~icons/figma/folder'
import IconGraphicEq from '~icons/figma/graphic-eq'
import IconGridView from '~icons/figma/grid-view'
import IconGroup from '~icons/figma/group'
import IconHandshake from '~icons/figma/handshake'
import IconHome from '~icons/figma/home'
import IconInventory from '~icons/figma/inventory'
import IconLock from '~icons/figma/lock'
import IconLogout from '~icons/figma/logout'
import IconMenu from '~icons/figma/menu'
import IconMic from '~icons/figma/mic'
import IconMinus from '~icons/figma/minus'
import IconMix from '~icons/figma/mix'
import IconMoreDetail from '~icons/figma/moredetail'
import IconMoreVert from '~icons/figma/more-vert'
import IconMusicNote from '~icons/figma/music-note'
import IconNotifications from '~icons/figma/notifications'
import IconPackage from '~icons/figma/package'
import IconPackage2 from '~icons/figma/package-box'
import IconPayments from '~icons/figma/payments'
import IconPerson from '~icons/figma/person'
import IconReceipt from '~icons/figma/receipt'
import IconSearch from '~icons/figma/search'
import IconSell from '~icons/figma/sell'
import IconSettings from '~icons/figma/settings'
import IconSort from '~icons/figma/sort'
import IconSortByAlpha from '~icons/figma/sort-by-alpha'
import IconThumbDown from '~icons/figma/thumb-down'
import IconThumbUp from '~icons/figma/thumb-up'
import IconTrendingDown from '~icons/figma/trending-down'
import IconTrendingUp from '~icons/figma/trending-up'
import IconVerified from '~icons/figma/verified'
import IconWallet from '~icons/figma/account-balance-wallet'
import IconDownload from '~icons/lucide/download'
import IconEyeOff from '~icons/lucide/eye-off'
import IconSparkles from '~icons/lucide/sparkles'
import type { ComponentType, SVGProps } from 'react'

type IconComponent = ComponentType<SVGProps<SVGSVGElement>>

const iconComponents = {
  activity: IconGraphicEq,
  'account-box': IconAccountBox,
  'arrow-down-right': IconTrendingDown,
  'arrow-right': IconArrowForward,
  'arrow-up-right': IconTrendingUp,
  'badge-check': IconVerified,
  bell: IconNotifications,
  box: IconPackage2,
  calendar: IconCalendar,
  chart: IconFinance,
  check: IconDone,
  'chevron-down': IconChevronDown,
  'chevron-left': IconChevronLeft,
  'chevron-right': IconChevronRight,
  'chevron-up': IconChevronUp,
  'circle-plus': IconCircleAdd,
  clock: IconAccessTime,
  close: IconClose,
  'credit-card': IconWallet,
  dashboard: IconDashboard,
  'data-table': IconDataTable,
  delete: IconDelete,
  discount: IconDiscount,
  dollar: IconPayments,
  download: IconDownload,
  cancel: IconCancel,
  'clock-loader': IconClockLoader,
  copy: IconContentCopy,
  history: IconHistory,
  link: IconLink,
  notes: IconNotes,
  'play-circle': IconPlayCircle,
  sync: IconSynchronize,
  edit: IconEdit,
  'error-outline': IconErrorOutline,
  'ellipsis-vertical': IconMoreVert,
  eye: IconEyesOpen,
  'eye-off': IconEyeOff,
  file: IconDocument,
  filter: IconFilterList,
  folder: IconFolder,
  grid: IconGridView,
  handshake: IconHandshake,
  home: IconHome,
  inventory: IconInventory,
  lock: IconLock,
  logout: IconLogout,
  menu: IconMenu,
  microphone: IconMic,
  minus: IconMinus,
  more: IconMoreDetail,
  music: IconMusicNote,
  package: IconPackage,
  plus: IconAdd,
  power: IconLogout,
  receipt: IconReceipt,
  search: IconSearch,
  scissors: IconCut,
  sell: IconSell,
  settings: IconSettings,
  sliders: IconMix,
  sort: IconSort,
  'sort-alpha': IconSortByAlpha,
  sparkles: IconSparkles,
  'thumb-down': IconThumbDown,
  'thumb-up': IconThumbUp,
  'trending-down': IconTrendingDown,
  'trending-up': IconTrendingUp,
  user: IconPerson,
  users: IconGroup,
} satisfies Record<string, IconComponent>

export type IconName = keyof typeof iconComponents

export interface IconProps extends SVGProps<SVGSVGElement> {
  name: IconName
  size?: number
}

export function Icon({ name, size = 20, ...props }: IconProps) {
  const IconComponent = iconComponents[name]

  return <IconComponent aria-hidden="true" height={size} width={size} {...props} />
}
