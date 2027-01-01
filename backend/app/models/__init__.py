from app.models.menu import MenuCategory, MenuItem
from app.models.order import Bill, Counter, Coupon, Order, Table
from app.models.people import Attendance, Customer, Employee, Feedback, SalaryRecord
from app.models.restaurant import Restaurant
from app.models.session import Session
from app.models.system import Announcement, AuditLog, ChatMessage, HelpVideo, MenuRequest, Notification, SiteVisit
from app.models.user import User

DOCUMENT_MODELS = [
    User,
    Restaurant,
    MenuCategory,
    MenuItem,
    Table,
    Order,
    Bill,
    Customer,
    Feedback,
    Employee,
    Attendance,
    SalaryRecord,
    Notification,
    AuditLog,
    Session,
    Counter,
    Coupon,
    ChatMessage,
    Announcement,
    HelpVideo,
    MenuRequest,
    SiteVisit,
]
