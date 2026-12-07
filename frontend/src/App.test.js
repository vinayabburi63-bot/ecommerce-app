import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
jest.mock("./api/axios", () => ({
  __esModule: true,
  default: { get: jest.fn() },
}));
import App from "./App";
import api from "./api/axios";

const feedJobs = [
  {
    id: "telegram-1234",
    company: "Razorpay",
    initials: "R",
    color: "blue",
    role: "Software Engineer — New Grad",
    category: "Engineering",
    location: "Bengaluru, India",
    workMode: "Remote",
    type: "Full-time",
    salary: "Not disclosed",
    posted: "Today",
    postedDays: 0,
    description: "An entry-level engineering opportunity.",
    tags: ["Software", "Fresher friendly"],
    applyUrl: "https://careers.razorpay.example/job/1234",
    applyType: "direct",
    sourceUrl: "https://t.me/offcampusjobs4u/1234",
  },
  {
    id: "telegram-1235",
    company: "Acme",
    initials: "A",
    color: "lilac",
    role: "Graduate Data Analyst",
    category: "Data",
    location: "Chennai, India",
    workMode: "Hybrid",
    type: "See listing",
    salary: "Not disclosed",
    posted: "Yesterday",
    postedAt: new Date(new Date().setDate(new Date().getDate() - 1)).toISOString(),
    postedDays: 1,
    description: "A graduate role for people starting their careers.",
    tags: ["Data", "Fresher friendly"],
    applyUrl: "https://offcampusjobs4u.example/jobs/1235",
    applyType: "listing",
    sourceUrl: "https://t.me/offcampusjobs4u/1235",
  },
];

beforeEach(() => {
  localStorage.clear();
  jest.spyOn(api, "get").mockResolvedValue({
    data: {
      jobs: feedJobs,
      source: "OffCampusJobs4u.com",
      sourceUrl: "https://t.me/offcampusjobs4u",
      lastSyncedAt: new Date().toISOString(),
    },
  });
});

afterEach(() => {
  jest.restoreAllMocks();
});

test("loads Telegram job listings and searches by role", async () => {
  render(<App />);

  expect(await screen.findByRole("button", { name: "Software Engineer — New Grad" })).toBeInTheDocument();
  expect(screen.getByRole("button", { name: "Graduate Data Analyst" })).toBeInTheDocument();
  expect(screen.getByText("Yesterday")).toBeInTheDocument();

  fireEvent.change(screen.getByRole("searchbox", { name: /search jobs/i }), {
    target: { value: "product designer" },
  });

  expect(screen.queryByRole("button", { name: "Software Engineer — New Grad" })).not.toBeInTheDocument();
  expect(screen.queryByRole("button", { name: "Graduate Data Analyst" })).not.toBeInTheDocument();
});

test("saves a role and opens its direct employer application link", async () => {
  const openWindow = jest.spyOn(window, "open").mockImplementation(() => null);
  render(<App />);

  await screen.findByRole("button", { name: "Software Engineer — New Grad" });
  fireEvent.click(screen.getByRole("button", { name: /save software engineer/i }));
  fireEvent.click(screen.getByRole("tab", { name: /saved jobs/i }));
  fireEvent.click(screen.getByRole("button", { name: "Software Engineer — New Grad" }));

  const dialog = screen.getByRole("dialog");
  expect(within(dialog).getByText(/direct application link was found/i)).toBeInTheDocument();
  fireEvent.click(within(dialog).getByRole("button", { name: /open direct application/i }));

  expect(openWindow).toHaveBeenCalledWith(
    "https://careers.razorpay.example/job/1234",
    "_blank",
    "noopener,noreferrer"
  );
  await waitFor(() => {
    expect(within(screen.getByRole("dialog")).getByRole("button", { name: /open application link/i })).toBeInTheDocument();
  });
});
