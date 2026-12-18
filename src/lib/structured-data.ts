import type { Page } from '@/payload-types';
import type { ContentItem } from './related';
import type { SiteSeo } from './site-seo';

// Structured data the template builds from what the CMS already holds: the
// business (with its type and opening hours) and the WebSite from the site's
// settings, a BreadcrumbList from the
// URL path and the titles of the pages on it, an FAQPage from the page's FAQ
// blocks, and a typed entry for each content item. Pure, so the contract test
// (`structured-data.test.ts`) drives it without a database; the catch-all
// route renders the result through `jsonLdScriptHtml`.
//
// It asserts only what the settings and the document state. A page's stored
// JSON-LD (`seo.jsonLd`, carried verbatim from a migrated source) is the
// page's own claim and always wins: nothing is generated with a type the
// stored blocks already carry, and a page whose stored blocks name any type
// outside `NEVER_THE_BUSINESS` gets no generated Organization or WebSite,
// because that type may describe the business under a name we cannot list
// (`LocalBusiness`, `Dentist`, …) and a second entity beside it could
// contradict its name or address. Blocks that only describe the page
// (an FAQ, a breadcrumb, an article) leave the site's identity in place.

type JsonLd = Record<string, unknown>;

const CONTEXT = 'https://schema.org';

/** Every `@type` named anywhere in `blocks`, `@graph` members included. */
export function jsonLdTypes(blocks: unknown[]): Set<string> {
  const types = new Set<string>();
  const walk = (node: unknown) => {
    if (Array.isArray(node)) {
      node.forEach(walk);
      return;
    }
    if (!node || typeof node !== 'object') return;
    for (const [key, value] of Object.entries(node)) {
      if (key === '@type') {
        for (const t of Array.isArray(value) ? value : [value]) {
          if (typeof t === 'string') types.add(t);
        }
      } else {
        walk(value);
      }
    }
  };
  walk(blocks);
  return types;
}

const absolute = (url: string | null | undefined, baseUrl: string) => {
  if (!url) return undefined;
  try {
    return new URL(url, `${baseUrl}/`).href;
  } catch {
    return undefined;
  }
};

const organizationId = (baseUrl: string) => `${baseUrl}/#organization`;

// The schema.org types under Organization, from
// https://schema.org/version/latest/schemaorg-current-https-types.csv
// (2026-12-15). A business type is served only when it is one of them, written
// as schema.org writes it: search engines cannot read an entity of any other
// type ("Salon", "hair salon"), so the business keeps its default type.
const BUSINESS_TYPES = new Set(
  `
  AccountingService AdultEntertainment Airline AmusementPark AnimalShelter
  ArchiveOrganization ArtGallery Attorney Audiology AutoBodyShop AutoDealer
  AutoPartsStore AutoRental AutoRepair AutoWash AutomatedTeller
  AutomotiveBusiness Bakery BankOrCreditUnion BarOrPub BeautySalon
  BedAndBreakfast BikeStore BookStore BowlingAlley Brewery CafeOrCoffeeShop
  Campground Casino ChildCare ClothingStore CollegeOrUniversity ComedyClub
  CommunityHealth ComputerStore Consortium ConvenienceStore Cooperative
  Corporation CovidTestingFacility DanceGroup DaySpa Dentist DepartmentStore
  Dermatology DiagnosticLab DietNutrition Distillery DryCleaningOrLaundry
  EducationalOrganization Electrician ElectronicsStore ElementarySchool
  Emergency EmergencyService EmploymentAgency EntertainmentBusiness
  ExerciseGym FastFoodRestaurant FinancialService FireStation Florist
  FoodEstablishment FundingAgency FundingScheme FurnitureStore GardenStore
  GasStation GeneralContractor Geriatric GolfCourse GovernmentOffice
  GovernmentOrganization GroceryStore Gynecologic HVACBusiness HairSalon
  HardwareStore HealthAndBeautyBusiness HealthClub HighSchool HobbyShop
  HomeAndConstructionBusiness HomeGoodsStore Hospital Hostel Hotel
  HousePainter IceCreamShop IndividualPhysician InsuranceAgency InternetCafe
  JewelryStore LegalService Library LibrarySystem LiquorStore LocalBusiness
  Locksmith LodgingBusiness MedicalBusiness MedicalClinic
  MedicalOrganization MensClothingStore MiddleSchool Midwifery
  MobilePhoneStore Motel MotorcycleDealer MotorcycleRepair MovieRentalStore
  MovieTheater MovingCompany MusicGroup MusicStore NGO NailSalon
  NewsMediaOrganization NightClub Notary Nursing Obstetric
  OfficeEquipmentStore Oncologic OnlineBusiness OnlineMarketplace
  OnlineStore Ophthalmology Optician Optometric Organization Otolaryngologic
  OutletStore PawnShop Pediatric PerformingGroup PetStore Pharmacy Physician
  PhysiciansOffice Physiotherapy PlasticSurgery Plumber Podiatric
  PoliceStation PoliticalParty PostOffice Preschool PrimaryCare
  ProfessionalService Project Psychiatric PublicHealth PublicSwimmingPool
  RadioStation RealEstateAgent RecyclingCenter ResearchOrganization
  ResearchProject Resort Restaurant RoofingContractor School
  SearchRescueOrganization SelfStorage ShoeStore ShoppingCenter SkiResort
  SportingGoodsStore SportsActivityLocation SportsClub SportsOrganization
  SportsTeam StadiumOrArena Store TattooParlor TelevisionStation
  TennisComplex TheaterGroup TireShop TouristInformationCenter ToyStore
  TravelAgency VacationRental VeterinaryCare WholesaleStore Winery
  WorkersUnion
`
    .trim()
    .split(/\s+/),
);
// Those of them that never take opening hours: schema.org gives hours to a
// local business or a place.
const TYPES_WITHOUT_HOURS = new Set(
  `
  Airline Consortium Cooperative Corporation DanceGroup DiagnosticLab
  FundingAgency FundingScheme GovernmentOrganization LibrarySystem
  MedicalOrganization MusicGroup NGO NewsMediaOrganization OnlineBusiness
  OnlineMarketplace OnlineStore Organization PerformingGroup PoliticalParty
  Project ResearchOrganization ResearchProject SearchRescueOrganization
  SportsOrganization SportsTeam TheaterGroup VeterinaryCare WorkersUnion
`
    .trim()
    .split(/\s+/),
);

// A 24-hour time in the form schema.org reads ("09:00"); null otherwise.
function schemaTime(value: string | null | undefined): string | null {
  const match = /^(\d{1,2}):([0-5]\d)$/.exec(value?.trim() ?? '');
  if (!match || Number(match[1]) > 23) return null;
  return `${match[1].padStart(2, '0')}:${match[2]}`;
}

/** The settings' opening hours, each row with its days and both times. */
function openingHoursJsonLd(rows: NonNullable<SiteSeo>['openingHours']) {
  return (rows ?? []).flatMap((row) => {
    const days = row.days ?? [];
    const opens = schemaTime(row.opens);
    const closes = schemaTime(row.closes);
    if (!days.length || !opens || !closes) return [];
    return [
      { '@type': 'OpeningHoursSpecification', dayOfWeek: days, opens, closes },
    ];
  });
}

/**
 * The business as its settings describe it; null without a brand name. Its
 * type is the settings' business type when schema.org has it under
 * Organization, else Organization. Opening hours are served only with a type
 * that takes them.
 */
export function organizationJsonLd(
  site: SiteSeo,
  baseUrl: string,
): JsonLd | null {
  const name = site?.brandName?.trim();
  if (!name) return null;
  const sameAs = (site?.socialLinks ?? [])
    .map((link) => link.href?.trim())
    .filter((href): href is string => !!href && /^https?:\/\//i.test(href));
  const declared = site?.businessType?.trim();
  const type =
    declared && BUSINESS_TYPES.has(declared) ? declared : 'Organization';
  const hours = TYPES_WITHOUT_HOURS.has(type)
    ? []
    : openingHoursJsonLd(site?.openingHours);
  return {
    '@context': CONTEXT,
    '@type': type,
    '@id': organizationId(baseUrl),
    name,
    url: baseUrl,
    logo: absolute(site?.logoUrl, baseUrl),
    sameAs: sameAs.length ? sameAs : undefined,
    email: site?.contact?.email?.trim() || undefined,
    telephone: site?.contact?.phone?.trim() || undefined,
    address: site?.contact?.address?.trim() || undefined,
    openingHoursSpecification: hours.length ? hours : undefined,
  };
}

/**
 * The site as its settings describe it; null without a brand name. On the
 * home page `description` is the page's own meta description, so the two
 * descriptions a reader of that page sees agree (Site health's identity
 * check compares them); elsewhere it is the site's default.
 */
export function websiteJsonLd(
  site: SiteSeo,
  baseUrl: string,
  description?: string | null,
): JsonLd | null {
  const name = site?.brandName?.trim();
  if (!name) return null;
  return {
    '@context': CONTEXT,
    '@type': 'WebSite',
    '@id': `${baseUrl}/#website`,
    name,
    url: baseUrl,
    description:
      description?.trim() || site?.defaultSeo?.description?.trim() || undefined,
    publisher: { '@id': organizationId(baseUrl) },
  };
}

/** One step of a breadcrumb trail: a document that exists at `url`. */
export type Crumb = { name: string; url: string };

/**
 * The trail from the home page to the current document. `trail` holds only
 * documents that exist — a path segment with no page of its own is left out
 * rather than linked to a URL that would not be found. Fewer than two steps is
 * no trail.
 */
export function breadcrumbJsonLd(trail: Crumb[]): JsonLd | null {
  const steps = trail.filter((c) => c.name.trim());
  if (steps.length < 2) return null;
  return {
    '@context': CONTEXT,
    '@type': 'BreadcrumbList',
    itemListElement: steps.map((step, i) => ({
      '@type': 'ListItem',
      position: i + 1,
      name: step.name.trim(),
      item: step.url,
    })),
  };
}

/** The questions and answers of every FAQ block on the page, as written. */
export function faqPageJsonLd(layout: Page['layout']): JsonLd | null {
  const questions = (layout ?? [])
    .flatMap((block) => (block.blockType === 'faq' ? (block.items ?? []) : []))
    .map((item) => ({
      question: item.question?.trim(),
      answer: item.answer?.trim(),
    }))
    .filter((qa) => qa.question && qa.answer)
    .map((qa) => ({
      '@type': 'Question',
      name: qa.question,
      acceptedAnswer: { '@type': 'Answer', text: qa.answer },
    }));
  if (!questions.length) return null;
  return { '@context': CONTEXT, '@type': 'FAQPage', mainEntity: questions };
}

// Types whose items are editorial works, where a modification date and a
// publisher are schema.org properties. Any other declared type (an Event, a
// JobPosting) keeps only the properties it had.
const CREATIVE_WORK_TYPES = new Set([
  'CreativeWork',
  'Article',
  'BlogPosting',
  'NewsArticle',
  'TechArticle',
  'Report',
  'ScholarlyArticle',
  'PodcastEpisode',
  'Episode',
  'Review',
  'HowTo',
]);

/**
 * Typed markup for a content item. `@type` is the collection's declared
 * schema type. The author stays the free-text name the item stores, as a
 * Person, since that is all the CMS knows about them.
 */
export function itemJsonLd(
  item: ContentItem,
  schemaType: string,
  url: string,
  site: SiteSeo,
  baseUrl: string,
): JsonLd | null {
  if (!item.title) return null;
  const creativeWork = CREATIVE_WORK_TYPES.has(schemaType);
  const brand = site?.brandName?.trim();
  const logo = absolute(site?.logoUrl, baseUrl);
  return {
    '@context': CONTEXT,
    '@type': schemaType,
    headline: item.title,
    description: item.metaDescription?.trim() || undefined,
    datePublished: item.publishDate ?? undefined,
    dateModified: creativeWork ? (item.updatedAt ?? undefined) : undefined,
    author: item.author ? { '@type': 'Person', name: item.author } : undefined,
    publisher:
      creativeWork && brand
        ? {
            '@type': 'Organization',
            '@id': organizationId(baseUrl),
            name: brand,
            logo: logo ? { '@type': 'ImageObject', url: logo } : undefined,
          }
        : undefined,
    image: absolute(item.ogImageUrl || item.featuredImage, baseUrl),
    url,
    mainEntityOfPage: { '@type': 'WebPage', '@id': url },
  };
}

// Types that describe a page or its parts, never the business itself.
const NEVER_THE_BUSINESS = new Set([
  'Answer',
  'Article',
  'BlogPosting',
  'BreadcrumbList',
  'FAQPage',
  'HowTo',
  'HowToStep',
  'ImageObject',
  'ItemList',
  'ListItem',
  'NewsArticle',
  'Question',
  'VideoObject',
  'WebPage',
]);

/**
 * The generated blocks a document may add beside what it stores: none whose
 * type the stored blocks already name, and no site entity when a stored type
 * might be the business.
 */
export function generatedBlocks(
  stored: unknown[],
  candidates: { site: (JsonLd | null)[]; page: (JsonLd | null)[] },
): JsonLd[] {
  const taken = jsonLdTypes(stored);
  const mayNameTheBusiness = [...taken].some(
    (type) => !NEVER_THE_BUSINESS.has(type),
  );
  const allowed = [
    ...(mayNameTheBusiness ? [] : candidates.site),
    ...candidates.page,
  ];
  return allowed.filter(
    (block): block is JsonLd => !!block && !taken.has(String(block['@type'])),
  );
}
