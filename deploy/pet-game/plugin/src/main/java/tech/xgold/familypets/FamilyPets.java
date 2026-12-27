package tech.xgold.familypets;

import com.google.gson.Gson;
import com.google.gson.JsonArray;
import com.google.gson.JsonElement;
import com.google.gson.JsonObject;
import com.google.gson.JsonParser;
import net.kyori.adventure.text.Component;
import net.kyori.adventure.text.format.NamedTextColor;
import org.bukkit.Bukkit;
import org.bukkit.Color;
import org.bukkit.Location;
import org.bukkit.Material;
import org.bukkit.NamespacedKey;
import org.bukkit.Registry;
import org.bukkit.World;
import org.bukkit.attribute.Attribute;
import org.bukkit.block.Barrel;
import org.bukkit.block.Block;
import org.bukkit.entity.AbstractHorse;
import org.bukkit.entity.Ageable;
import org.bukkit.entity.Breedable;
import org.bukkit.entity.Cat;
import org.bukkit.entity.Monster;
import org.bukkit.entity.ChestedHorse;
import org.bukkit.entity.Entity;
import org.bukkit.entity.EntityType;
import org.bukkit.entity.Fox;
import org.bukkit.entity.Frog;
import org.bukkit.entity.Horse;
import org.bukkit.entity.Llama;
import org.bukkit.entity.Mob;
import org.bukkit.entity.Parrot;
import org.bukkit.entity.Player;
import org.bukkit.entity.Rabbit;
import org.bukkit.entity.Sittable;
import org.bukkit.entity.Wolf;
import org.bukkit.event.Cancellable;
import org.bukkit.event.EventHandler;
import org.bukkit.event.EventPriority;
import org.bukkit.event.Listener;
import org.bukkit.event.block.Action;
import org.bukkit.event.block.BlockBreakEvent;
import org.bukkit.event.block.BlockBurnEvent;
import org.bukkit.event.block.BlockExplodeEvent;
import org.bukkit.event.block.BlockPlaceEvent;
import org.bukkit.event.block.BlockShearEntityEvent;
import org.bukkit.event.block.BlockDispenseArmorEvent;
import org.bukkit.event.entity.EntityDeathEvent;
import org.bukkit.entity.ItemDisplay;
import org.bukkit.util.Transformation;
import org.joml.AxisAngle4f;
import org.joml.Vector3f;
import org.bukkit.event.entity.EntityDamageEvent;
import org.bukkit.event.entity.EntityDamageByEntityEvent;
import io.papermc.paper.event.player.AsyncChatEvent;
import org.bukkit.block.BlockFace;
import org.bukkit.block.data.type.Bed;
import org.bukkit.event.entity.EntityEnterLoveModeEvent;
import org.bukkit.event.entity.EntityExplodeEvent;
import org.bukkit.event.entity.EntityPortalEvent;
import org.bukkit.event.entity.EntityTameEvent;
import org.bukkit.event.entity.EntityTargetEvent;
import org.bukkit.event.entity.EntityTransformEvent;
import org.bukkit.event.entity.PlayerLeashEntityEvent;
import org.bukkit.event.inventory.InventoryCloseEvent;
import org.bukkit.event.inventory.InventoryMoveItemEvent;
import org.bukkit.event.player.PlayerBucketEntityEvent;
import org.bukkit.event.player.PlayerInteractEntityEvent;
import org.bukkit.event.player.PlayerInteractEvent;
import org.bukkit.event.vehicle.VehicleEnterEvent;
import org.bukkit.inventory.EquipmentSlot;
import org.bukkit.inventory.Inventory;
import org.bukkit.inventory.InventoryHolder;
import org.bukkit.inventory.ItemStack;
import org.bukkit.inventory.meta.ItemMeta;
import io.papermc.paper.registry.RegistryAccess;
import io.papermc.paper.registry.RegistryKey;
import net.kyori.adventure.text.serializer.plain.PlainTextComponentSerializer;
import org.bukkit.persistence.PersistentDataContainer;
import org.bukkit.persistence.PersistentDataType;
import org.bukkit.plugin.java.JavaPlugin;
import org.bukkit.util.BoundingBox;
import org.bukkit.Particle;
import org.bukkit.Sound;
import org.bukkit.util.Vector;

import java.net.URI;
import java.net.http.HttpClient;
import java.net.http.HttpRequest;
import java.net.http.HttpResponse;
import java.time.Duration;
import java.util.ArrayList;
import java.util.Arrays;
import java.util.Comparator;
import java.util.HashMap;
import java.util.HashSet;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.Set;
import java.util.UUID;
import java.util.concurrent.ThreadLocalRandom;
import java.util.function.BiConsumer;

/**
 * No commands: a barrel renamed "!pet" marks a space when it is placed (the floor is the 9x9 one block
 * above it, with five blocks of room above that), and a name-tagged animal brought into an empty space
 * becomes that player's pet.
 *
 * The Minecraft half of Family Pets. The family API is the record and owns the rules; this plugin
 * shows each pet as a mob in its room, reports the room and barrel, carries out barrel actions the
 * website asked for, and passes in-game care to the API.
 *
 * Pet mobs are never saved to disk: they are spawned when their room is loaded, so there can be no
 * duplicates or leftovers.
 */
public final class FamilyPets extends JavaPlugin implements Listener {
    // The space, counted up from the barrel: the floor one block above it, then five blocks of room.
    private static final int RADIUS = 4, FLOOR = 1, CEILING = 6;
    private static final String BARREL_NAME = "!pet";
    private final Gson gson = new Gson();
    private final HttpClient http = HttpClient.newBuilder().version(HttpClient.Version.HTTP_1_1)
            .connectTimeout(Duration.ofSeconds(5)).build();
    private final NamespacedKey petKey = new NamespacedKey("familypets", "pet");
    private final NamespacedKey ownersKey = new NamespacedKey("familypets", "owners");
    private final NamespacedKey doneKey = new NamespacedKey("familypets", "done");
    private final NamespacedKey shopKey = new NamespacedKey("familypets", "shop");
    private Map<String, JsonObject> pets = new HashMap<>();
    private final Map<String, Mob> mobs = new HashMap<>();
    private final Map<String, Boolean> mobAway = new HashMap<>();
    // What a pet wears that its animal can't: item displays that keep up with it, by pet and slot.
    private final Map<String, Map<String, ItemDisplay>> worn = new HashMap<>();
    private final Map<String, Long> acting = new HashMap<>(); // which behavior each mob has started
    // Things that happened near a pet space, by pet, until the next poll has passed them on.
    private final Map<String, Long> noisy = new HashMap<>(), busy = new HashMap<>(), frightened = new HashMap<>();
    private final Map<String, Long> met = new HashMap<>(); // so one visitor isn't reported over and over
    private static final Set<String> CUES = Set.of("sit", "come", "stay", "spin", "jump", "dig", "speak", "down", "fetch");
    private final Map<String, String> sentRooms = new HashMap<>();
    private final Set<String> running = new HashSet<>();
    private final Set<String> caring = new HashSet<>();
    private final Set<String> adopting = new HashSet<>();
    private final Map<UUID, Long> refused = new HashMap<>(); // animals that can't be adopted yet, and when to look again
    private String apiUrl, secret;
    private boolean polling, reachable = true;
    private long ticks;

    @Override
    public void onEnable() {
        saveDefaultConfig();
        apiUrl = getConfig().getString("api-url", "");
        secret = getConfig().getString("secret", "");
        if (secret.isBlank()) {
            getLogger().severe("No secret in config.yml. Run install.py; Family Pets stays off until then.");
            getServer().getPluginManager().disablePlugin(this);
            return;
        }
        getServer().getPluginManager().registerEvents(this, this);
        getServer().getScheduler().runTaskTimer(this, this::tick, 40L, 40L);
        getServer().getScheduler().runTaskTimer(this, () -> worn.forEach(this::carry), 42L, 2L);
    }

    @Override
    public void onDisable() {
        worn.values().forEach(slots -> slots.values().forEach(Entity::remove));
        worn.clear();
        mobs.values().forEach(Entity::remove);
        mobs.clear();
    }

    // ---- Talking to the API -------------------------------------------------------------------

    /** Calls the API off the main thread and answers on it. A null body is a GET. */
    private void api(String path, Object body, BiConsumer<Boolean, JsonObject> then) {
        HttpRequest.Builder request = HttpRequest.newBuilder(URI.create(apiUrl + path))
                .timeout(Duration.ofSeconds(10)).header("X-Pets-Secret", secret);
        if (body != null) {
            request.header("Content-Type", "application/json").POST(HttpRequest.BodyPublishers.ofString(gson.toJson(body)));
        }
        http.sendAsync(request.build(), HttpResponse.BodyHandlers.ofString()).whenComplete((response, error) -> {
            JsonObject json = null;
            try {
                if (error == null) json = JsonParser.parseString(response.body()).getAsJsonObject();
            } catch (RuntimeException ignored) {
                // an error page rather than JSON: treated as unreachable below
            }
            boolean ok = json != null && response.statusCode() < 300;
            JsonObject answer = json != null ? json : new JsonObject();
            if (json == null) {
                answer.addProperty("error", "Family Pets is not answering. Try again shortly.");
                answer.addProperty("unreachable", true);
            }
            if (isEnabled()) getServer().getScheduler().runTask(this, () -> then.accept(ok, answer));
        });
    }

    /** Tries a second time if the API couldn't be reached. The request id stops it counting twice. */
    private void once(String path, JsonObject body, BiConsumer<Boolean, JsonObject> then) {
        api(path, body, (ok, json) -> {
            if (json.has("unreachable") && path.endsWith("/care")) api(path, body, then);
            else then.accept(ok, json);
        });
    }

    private void tick() {
        ticks++;
        if (!polling) {
            polling = true;
            api("/pets/server/state" + presence(), null, (ok, json) -> {
                polling = false;
                if (ok != reachable) {
                    reachable = ok;
                    getLogger().info(ok ? "Family API is answering again." : "Family API unavailable: " + text(json, "error"));
                }
                if (ok) sync(json);
            });
        }
        if (ticks % 3 == 0) mobs.forEach(this::wander);
        if (ticks % 5 == 0) pets.values().forEach(this::sendRoom);
        pets.values().forEach(this::lookForNewPet);
    }

    private void sync(JsonObject state) {
        Map<String, JsonObject> next = new HashMap<>();
        for (JsonElement element : state.getAsJsonArray("pets")) {
            JsonObject pet = element.getAsJsonObject();
            next.put(text(pet, "id"), pet);
        }
        pets = next;
        mobs.keySet().stream().filter(id -> !pets.containsKey(id)).toList().forEach(this::removeMob);
        pets.values().forEach(this::showMob);
        pets.values().forEach(this::act);
        for (JsonElement element : state.getAsJsonArray("commands")) run(element.getAsJsonObject());
    }

    // ---- The pet itself ------------------------------------------------------------------------

    private void removeMob(String id) {
        Mob mob = mobs.remove(id);
        acting.remove(id);
        if (mob != null) mob.remove();
        Map<String, ItemDisplay> extras = worn.remove(id);
        if (extras != null) extras.values().forEach(Entity::remove);
    }

    private Block home(JsonObject pet) {
        if (!pet.has("home") || pet.get("home").isJsonNull()) return null;
        JsonObject home = pet.getAsJsonObject("home");
        World world = Bukkit.getWorld(text(home, "world"));
        return world == null ? null : world.getBlockAt(home.get("x").getAsInt(), home.get("y").getAsInt(), home.get("z").getAsInt());
    }

    private static boolean away(JsonObject pet) {
        return pet.has("away") && !pet.get("away").isJsonNull();
    }

    private void showMob(JsonObject pet) {
        String id = text(pet, "id");
        Block home = home(pet);
        if (home == null || text(pet, "species").isEmpty()) {
            removeMob(id);
            return;
        }
        boolean away = away(pet);
        World world = home.getWorld();
        int x = away ? pet.getAsJsonObject("away").get("x").getAsInt() : home.getX();
        int z = away ? pet.getAsJsonObject("away").get("z").getAsInt() : home.getZ();
        if (!world.isChunkLoaded(x >> 4, z >> 4)) {
            removeMob(id);
            return;
        }
        Mob mob = mobs.get(id);
        if (mob == null || !mob.isValid() || mobAway.getOrDefault(id, false) != away) {
            removeMob(id);
            Location spot = away ? hidingSpot(world, x, z, home) : roomSpot(home);
            mob = (Mob) world.spawnEntity(spot, EntityType.valueOf(text(pet, "species").toUpperCase(Locale.ROOT)));
            mob.setPersistent(false);
            mob.setRemoveWhenFarAway(false);
            mob.setInvulnerable(true);
            mob.setCanPickupItems(false);
            mob.getPersistentDataContainer().set(petKey, PersistentDataType.STRING, id);
            // No goals of its own: a pet does not flee, follow, hunt or eat. The plugin walks it about.
            Bukkit.getMobGoals().removeAllGoals(mob);
            applyVariant(mob, text(pet, "variant"));
            mobs.put(id, mob);
            mobAway.put(id, away);
        }
        boolean adult = pet.get("adult").getAsBoolean();
        mob.customName(Component.text(text(pet, "name")));
        mob.setCustomNameVisible(true);
        if (mob instanceof Ageable ageable) {
            if (adult) ageable.setAdult();
            else ageable.setBaby();
        }
        if (mob instanceof Breedable breedable) {
            breedable.setAgeLock(true);
            breedable.setBreed(false);
        }
        // Parrots have no baby model, so a young one is simply small.
        if (mob.getType() == EntityType.PARROT && mob.getAttribute(Attribute.SCALE) != null) {
            mob.getAttribute(Attribute.SCALE).setBaseValue(adult ? 1.0 : 0.7);
        }
        Location at = mob.getLocation();
        if (!away && (!at.getWorld().equals(world) || Math.abs(at.getX() - home.getX() - 0.5) > RADIUS + 0.6
                || Math.abs(at.getZ() - home.getZ() - 0.5) > RADIUS + 0.6 || at.getY() < home.getY() + FLOOR + 0.5 || at.getY() > home.getY() + CEILING + 2)) {
            mob.teleport(roomSpot(home));
        }
        dress(id, pet, mob);
    }

    // ---- What it wears -------------------------------------------------------------------------

    /** The slot the animal draws by itself, or null if the item has to be carried beside it. */
    private static EquipmentSlot natural(EntityType type, String slot, String item) {
        if (slot.equals("body") && (type == EntityType.HORSE && item.endsWith("_horse_armor")
                || type == EntityType.WOLF && item.equals("wolf_armor")
                || type == EntityType.LLAMA && item.endsWith("_carpet"))) return EquipmentSlot.BODY;
        if (slot.equals("back") && item.equals("saddle") && (type == EntityType.HORSE || type == EntityType.CAMEL)) return EquipmentSlot.SADDLE;
        if (slot.equals("held") && type == EntityType.FOX) return EquipmentSlot.HAND;
        return null;
    }

    /** The website's own looks have no item, so a plain one stands in. */
    private static Material wearable(String look) {
        return switch (look) {
            case "collar" -> Material.RED_CARPET;
            case "bow" -> Material.BLUE_WOOL;
            case "hat" -> Material.YELLOW_WOOL;
            default -> Material.matchMaterial(look);
        };
    }

    /** These are pictures of the items: the real ones stay in the barrel, and a pet never drops anything. */
    private void dress(String id, JsonObject pet, Mob mob) {
        JsonObject outfit = pet.has("outfit") && pet.get("outfit").isJsonObject() ? pet.getAsJsonObject("outfit") : new JsonObject();
        Map<EquipmentSlot, Material> own = new HashMap<>();
        Map<String, Material> beside = new HashMap<>();
        for (String slot : outfit.keySet()) {
            String look = outfit.get(slot).getAsString();
            Material material = wearable(look);
            if (material == null || !material.isItem() || material.isAir()) continue;
            EquipmentSlot natural = natural(mob.getType(), slot, look);
            if (natural != null) own.put(natural, material);
            else beside.put(slot, material);
        }
        for (EquipmentSlot slot : List.of(EquipmentSlot.BODY, EquipmentSlot.SADDLE, EquipmentSlot.HAND)) {
            if (!mob.canUseEquipmentSlot(slot)) continue;
            ItemStack now = mob.getEquipment().getItem(slot);
            Material wanted = own.getOrDefault(slot, Material.AIR);
            if (now.getType() != wanted) mob.getEquipment().setItem(slot, wanted == Material.AIR ? null : new ItemStack(wanted), true);
        }
        Map<String, ItemDisplay> shown = worn.computeIfAbsent(id, key -> new HashMap<>());
        shown.entrySet().removeIf(entry -> {
            boolean keep = beside.containsKey(entry.getKey()) && entry.getValue().isValid();
            if (!keep) entry.getValue().remove();
            return !keep;
        });
        beside.forEach((slot, material) -> {
            ItemDisplay display = shown.computeIfAbsent(slot, key -> mob.getWorld().spawn(mob.getLocation(), ItemDisplay.class, made -> {
                made.setPersistent(false);
                made.setTeleportDuration(2);
                made.getPersistentDataContainer().set(petKey, PersistentDataType.STRING, id);
            }));
            if (display.getItemStack() == null || display.getItemStack().getType() != material) display.setItemStack(new ItemStack(material));
            float size = (slot.equals("body") || slot.equals("back") ? 0.55f : 0.35f) * (pet.get("adult").getAsBoolean() ? 1f : 0.7f);
            display.setTransformation(new Transformation(new Vector3f(), new AxisAngle4f(), new Vector3f(size, size, size), new AxisAngle4f()));
        });
    }

    /** Keeps each carried item where its slot is as the animal moves and turns. */
    private void carry(String id, Map<String, ItemDisplay> shown) {
        Mob mob = mobs.get(id);
        if (mob == null || !mob.isValid()) return;
        double tall = mob.getHeight(), eyes = mob.getEyeHeight(), nose = mob.getWidth() / 2;
        float yaw = mob.getBodyYaw();
        double sin = Math.sin(Math.toRadians(yaw)), cos = Math.cos(Math.toRadians(yaw));
        shown.forEach((slot, display) -> {
            double ahead = switch (slot) { case "head" -> nose; case "neck" -> nose + 0.05; case "held" -> nose + 0.3; default -> 0; };
            double up = switch (slot) {
                case "head" -> eyes + 0.3;
                case "neck" -> eyes - 0.15;
                case "held" -> eyes - 0.1;
                case "body" -> tall * 0.7;
                case "back" -> tall + 0.1;
                case "legs" -> tall * 0.35;
                default -> 0.1;
            };
            Location at = mob.getLocation().add(-sin * ahead, up, cos * ahead);
            at.setYaw(yaw);
            at.setPitch(0);
            display.teleport(at);
        });
    }

    @EventHandler(ignoreCancelled = true)
    public void onShear(BlockShearEntityEvent event) { protect(event.getEntity(), event); }

    @EventHandler(ignoreCancelled = true)
    public void onDispense(BlockDispenseArmorEvent event) { protect(event.getTargetEntity(), event); }

    @EventHandler
    public void onDeath(EntityDeathEvent event) {
        if (petId(event.getEntity()) != null) event.getDrops().clear(); // even /kill gets no copies of what it wore
    }

    private static boolean canStand(Block feet) {
        return feet.getRelative(0, -1, 0).getType().isSolid() && feet.isPassable() && !feet.isLiquid()
                && feet.getRelative(0, 1, 0).isPassable() && !feet.getRelative(0, 1, 0).isLiquid();
    }

    private static List<Block> spots(Block barrel) {
        List<Block> spots = new ArrayList<>();
        for (int dx = -RADIUS; dx <= RADIUS; dx++) {
            for (int dz = -RADIUS; dz <= RADIUS; dz++) {
                for (int dy = FLOOR + 1; dy <= FLOOR + 3; dy++) {
                    Block feet = barrel.getRelative(dx, dy, dz);
                    if (canStand(feet)) {
                        spots.add(feet);
                        break;
                    }
                }
            }
        }
        return spots;
    }

    private static Location middle(Block block) {
        return block.getLocation().add(0.5, 0, 0.5);
    }

    /** A random standable place inside the space, or the middle of its floor when there is none. */
    private Location roomSpot(Block barrel) {
        List<Block> spots = spots(barrel);
        Block spot = spots.isEmpty() ? barrel.getRelative(0, FLOOR + 1, 0) : spots.get(ThreadLocalRandom.current().nextInt(spots.size()));
        return middle(spot);
    }

    /** The standable place closest to somewhere, or with away set, the one furthest from it. */
    private Location spotBy(Block barrel, Location target, boolean away) {
        Comparator<Location> distance = Comparator.comparingDouble(spot -> spot.distanceSquared(target));
        return spots(barrel).stream().map(FamilyPets::middle).min(away ? distance.reversed() : distance).orElseGet(() -> roomSpot(barrel));
    }

    /** Where a runaway waits: dry ground at or near the chosen column. Searched from the top, except under the Nether's roof. */
    private Location hidingSpot(World world, int x, int z, Block home) {
        boolean roofed = world.getEnvironment() == World.Environment.NETHER;
        for (int ring = 0; ring <= 12; ring += 3) {
            for (int dx = -ring; dx <= ring; dx += 3) {
                for (int dz = -ring; dz <= ring; dz += 3) {
                    if (!world.isChunkLoaded((x + dx) >> 4, (z + dz) >> 4)) continue;
                    int top = roofed ? 110 : world.getHighestBlockYAt(x + dx, z + dz) + 1;
                    for (int y = top; y > (roofed ? 32 : top - 4); y--) {
                        Block feet = world.getBlockAt(x + dx, y, z + dz);
                        if (canStand(feet)) return feet.getLocation().add(0.5, 0, 0.5);
                    }
                }
            }
        }
        return new Location(world, x + 0.5, Math.max(home.getY(), world.getHighestBlockYAt(x, z) + 1), z + 0.5);
    }

    private void wander(String id, Mob mob) {
        JsonObject pet = pets.get(id);
        // Only for a server that does not choose behaviors yet.
        if (pet == null || away(pet) || doing(pet) != null || !mob.isValid() || ThreadLocalRandom.current().nextBoolean()) return;
        Block home = home(pet);
        if (home != null) mob.getPathfinder().moveTo(roomSpot(home), 1.0);
    }

    // ---- What it is doing ----------------------------------------------------------------------
    // The API chooses; this acts it out with what a vanilla mob can do.

    private static JsonObject doing(JsonObject pet) {
        return pet.has("doing") && !pet.get("doing").isJsonNull() ? pet.getAsJsonObject("doing") : null;
    }

    private static Location centre(Block barrel) {
        return barrel.getLocation().add(0.5, FLOOR + 2, 0.5);
    }

    /** Whose owner is beside their space, and where somebody else is, for the next poll. */
    private String presence() {
        List<String> near = new ArrayList<>(), strangers = new ArrayList<>(), scared = new ArrayList<>(), noise = new ArrayList<>(), working = new ArrayList<>();
        pets.forEach((id, pet) -> {
            Block barrel = home(pet);
            if (barrel == null || text(pet, "species").isEmpty()) return;
            Location centre = centre(barrel);
            for (Player player : barrel.getWorld().getPlayers()) {
                if (player.getLocation().distanceSquared(centre) > 12 * 12) continue;
                List<String> list = owns(pet, player.getUniqueId()) ? near : strangers;
                if (!list.contains(id)) list.add(id);
            }
            boolean monster = mobs.containsKey(id) && !barrel.getWorld().getNearbyEntities(centre, 8, 4, 8, entity -> entity instanceof Monster).isEmpty();
            if (monster || recent(frightened, id)) scared.add(id);
            if (recent(noisy, id)) noise.add(id);
            if (recent(busy, id)) working.add(id);
        });
        return "?near=" + String.join(",", near) + "&strangers=" + String.join(",", strangers) + "&scared=" + String.join(",", scared)
                + "&noise=" + String.join(",", noise) + "&busy=" + String.join(",", working);
    }

    private boolean recent(Map<String, Long> events, String id) {
        return ticks - events.getOrDefault(id, -100L) <= 1;
    }

    /** Marks every loaded pet space within reach of something that just happened. */
    private void happened(Location where, double reach, Map<String, Long> events, Player by) {
        pets.forEach((id, pet) -> {
            Block barrel = home(pet);
            if (barrel == null || !barrel.getWorld().equals(where.getWorld()) || centre(barrel).distanceSquared(where) > reach * reach) return;
            if (by == null || owns(pet, by.getUniqueId())) events.put(id, ticks);
        });
    }

    @EventHandler(priority = EventPriority.MONITOR, ignoreCancelled = true)
    public void onWorkBreak(BlockBreakEvent event) { work(event.getBlock().getLocation(), event.getPlayer()); }

    @EventHandler(priority = EventPriority.MONITOR, ignoreCancelled = true)
    public void onWorkPlace(BlockPlaceEvent event) { work(event.getBlock().getLocation(), event.getPlayer()); }

    private void work(Location where, Player player) {
        happened(where, 16, noisy, null);
        happened(where, 16, busy, player);
    }

    @EventHandler(priority = EventPriority.MONITOR, ignoreCancelled = true)
    public void onBang(EntityExplodeEvent event) { happened(event.getLocation(), 24, frightened, null); }

    /** A trick's name, alone or after the pet's name, said close to your pet. The message still reaches chat. */
    @EventHandler(ignoreCancelled = true)
    public void onChat(AsyncChatEvent event) {
        String said = PlainTextComponentSerializer.plainText().serialize(event.message()).toLowerCase(Locale.ROOT).replaceAll("[!.,?]", "").trim();
        String word = said.substring(said.lastIndexOf(' ') + 1);
        if (!CUES.contains(word)) return;
        Player player = event.getPlayer();
        getServer().getScheduler().runTask(this, () -> pets.forEach((id, pet) -> {
            Mob mob = mobs.get(id);
            if (mob == null || away(pet) || !owns(pet, player.getUniqueId()) || !mob.getWorld().equals(player.getWorld())
                    || mob.getLocation().distanceSquared(player.getLocation()) > 12 * 12) return;
            if (!said.equals(word) && !said.equals(text(pet, "name").toLowerCase(Locale.ROOT) + " " + word)) return;
            JsonObject body = new JsonObject();
            body.addProperty("uuid", player.getUniqueId().toString());
            body.addProperty("word", word);
            body.addProperty("requestId", UUID.randomUUID().toString());
            api("/pets/server/cue", body, (ok, json) -> say(player, text(json, ok ? "message" : "error")));
        }));
    }

    private void meet(Player player, String petId, String kind) {
        String key = player.getUniqueId() + petId + kind;
        if (ticks - met.getOrDefault(key, -100L) < 30) return;
        met.put(key, ticks);
        JsonObject body = new JsonObject();
        body.addProperty("uuid", player.getUniqueId().toString());
        body.addProperty("pet", petId);
        body.addProperty("kind", kind);
        body.addProperty("who", player.getName());
        api("/pets/server/met", body, (ok, json) -> { if (ok) say(player, text(json, "message")); });
    }

    private Player nearest(Block barrel, JsonObject owned) {
        Location centre = centre(barrel);
        return barrel.getWorld().getPlayers().stream()
                .filter(player -> player.getLocation().distanceSquared(centre) <= 16 * 16 && (owned == null || owns(owned, player.getUniqueId())))
                .min(Comparator.comparingDouble(player -> player.getLocation().distanceSquared(centre))).orElse(null);
    }

    private Location furniture(Block barrel, boolean bedOnly) {
        List<Block> found = new ArrayList<>();
        for (int dx = -RADIUS; dx <= RADIUS; dx++) {
            for (int dz = -RADIUS; dz <= RADIUS; dz++) {
                for (int dy = FLOOR + 1; dy <= FLOOR + 3; dy++) {
                    Block block = barrel.getRelative(dx, dy, dz);
                    boolean bed = block.getType().getKey().getKey().endsWith("_bed");
                    if (bed || !bedOnly && !block.getType().isAir() && !block.getType().isOccluding()) found.add(block);
                }
            }
        }
        if (found.isEmpty()) return roomSpot(barrel);
        Block block = found.get(ThreadLocalRandom.current().nextInt(found.size()));
        return bedOnly ? block.getLocation().add(0.5, 0.6, 0.5) : spotBy(barrel, middle(block), false);
    }

    private static void pose(Mob mob, String pose) {
        boolean down = !pose.isEmpty(), asleep = pose.equals("sleep");
        if (mob instanceof Sittable sitter) sitter.setSitting(down);
        if (mob instanceof Fox fox) fox.setSleeping(asleep);
        if (mob instanceof Cat cat) cat.setLyingDown(asleep);
    }

    private void act(JsonObject pet) {
        String id = text(pet, "id");
        Mob mob = mobs.get(id);
        JsonObject doing = doing(pet);
        Block barrel = home(pet);
        if (mob == null || !mob.isValid() || doing == null || barrel == null || away(pet)) return;
        String move = text(doing, "move"), fx = text(doing, "fx");
        boolean first = !Long.valueOf(doing.get("until").getAsLong()).equals(acting.put(id, doing.get("until").getAsLong()));
        Player owner = nearest(barrel, pet);
        if (first) {
            pose(mob, "");
            Location to = switch (move) {
                case "spot", "run" -> roomSpot(barrel);
                case "owner" -> owner == null ? null : spotBy(barrel, owner.getLocation(), false);
                case "retreat" -> {
                    Player anyone = nearest(barrel, null);
                    yield spotBy(barrel, anyone == null ? centre(barrel) : anyone.getLocation(), true);
                }
                case "corner", "front" -> spotBy(barrel, centre(barrel).add(ThreadLocalRandom.current().nextInt(-1, 2), 0, ThreadLocalRandom.current().nextInt(-1, 2)), true);
                case "bed" -> furniture(barrel, true);
                case "barrel" -> spotBy(barrel, centre(barrel), false);
                case "neighbor" -> pets.values().stream().filter(other -> other != pet && home(other) != null && home(other).getWorld().equals(barrel.getWorld()))
                        .map(other -> centre(home(other))).min(Comparator.comparingDouble(where -> where.distanceSquared(centre(barrel))))
                        .map(where -> spotBy(barrel, where, false)).orElse(null);
                case "furniture" -> furniture(barrel, false);
                default -> null;
            };
            if (to == null) mob.getPathfinder().stopPathfinding();
            else mob.getPathfinder().moveTo(to, move.equals("run") || move.equals("retreat") ? 1.5 : 1.0);
            // A request is said once, to its owner.
            if (owner != null && !text(doing, "request").isEmpty()) owner.sendActionBar(Component.text(text(pet, "name") + " " + text(doing, "line"), NamedTextColor.GOLD));
        } else if (move.equals("run")) {
            mob.getPathfinder().moveTo(roomSpot(barrel), 1.5);
        }
        if (doing.get("look").getAsBoolean() && owner != null) mob.lookAt(owner);
        // Lie or sit once it has arrived, or the pose would stop it on the way.
        if (!text(doing, "pose").isEmpty() && !mob.getPathfinder().hasPath()) pose(mob, text(doing, "pose"));
        perform(mob, fx, first);
    }

    private void perform(Mob mob, String fx, boolean first) {
        World world = mob.getWorld();
        Location at = mob.getLocation(), head = at.clone().add(0, mob.getHeight(), 0);
        switch (fx) {
            case "hop" -> { if (mob.isOnGround()) mob.setVelocity(new Vector(0, 0.42, 0)); }
            case "dig" -> {
                Block ground = at.getBlock().getRelative(0, -1, 0);
                if (!ground.getType().isAir()) world.spawnParticle(Particle.BLOCK, at, 16, 0.25, 0.1, 0.25, ground.getBlockData());
                world.playSound(at, Sound.BLOCK_GRAVEL_HIT, 0.5f, 1.2f);
            }
            case "thump" -> {
                world.playSound(at, Sound.BLOCK_WOOD_HIT, 0.8f, 0.6f);
                world.spawnParticle(Particle.CRIT, at, 4, 0.2, 0.05, 0.2, 0);
            }
            case "mimic" -> { if (first) world.playSound(at, Sound.ENTITY_PARROT_IMITATE_CREEPER, 0.4f, 1.3f); }
            case "nibble" -> world.playSound(at, Sound.ENTITY_GENERIC_EAT, 0.3f, 1.6f);
            case "groom" -> world.spawnParticle(Particle.SPLASH, head, 6, 0.15, 0.05, 0.15);
            case "turn" -> mob.setRotation(at.getYaw() + ThreadLocalRandom.current().nextInt(-90, 91), 0);
            case "spin" -> mob.setRotation(at.getYaw() + 120, 0);
            case "sleep" -> world.spawnParticle(Particle.CLOUD, head, 1, 0.05, 0.05, 0.05, 0.005);
            case "hearts" -> { if (first) world.spawnParticle(Particle.HEART, head.add(0, 0.3, 0), 3, 0.3, 0.2, 0.3); }
            case "sound" -> { if (first && mob.getAmbientSound() != null) world.playSound(at, mob.getAmbientSound(), 0.8f, 1f); }
            default -> { }
        }
    }

    // ---- A new pet ------------------------------------------------------------------------------

    private static final Set<EntityType> SPECIES = Set.of(EntityType.RABBIT, EntityType.CAT, EntityType.WOLF, EntityType.FOX,
            EntityType.PARROT, EntityType.HORSE, EntityType.FROG, EntityType.CAMEL, EntityType.LLAMA, EntityType.TURTLE, EntityType.ARMADILLO);

    /** In a space with no pet yet, the first name-tagged animal becomes the owner's. */
    private void lookForNewPet(JsonObject pet) {
        String id = text(pet, "id");
        Block barrel = home(pet);
        if (barrel == null || !text(pet, "species").isEmpty() || adopting.contains(id) || !barrel.getWorld().isChunkLoaded(barrel.getX() >> 4, barrel.getZ() >> 4)) return;
        BoundingBox space = new BoundingBox(barrel.getX() - RADIUS, barrel.getY() + FLOOR, barrel.getZ() - RADIUS,
                barrel.getX() + RADIUS + 1, barrel.getY() + CEILING + 1, barrel.getZ() + RADIUS + 1);
        for (Entity entity : barrel.getWorld().getNearbyEntities(space)) {
            if (!(entity instanceof Mob mob) || !SPECIES.contains(mob.getType()) || mob.customName() == null || petId(mob) != null) continue;
            if (mob.getPassengers().stream().anyMatch(passenger -> passenger instanceof Player)) continue;
            if (refused.getOrDefault(mob.getUniqueId(), 0L) > ticks) continue;
            adopt(pet, mob);
            return;
        }
    }

    /** Saddles, armor and chests stay on the animal until a player takes them off: adopting would destroy them. */
    private static boolean wearsGear(Mob mob) {
        if (mob instanceof ChestedHorse horse && horse.isCarryingChest()) return true;
        if (mob instanceof AbstractHorse horse && !horse.getInventory().isEmpty()) return true;
        for (EquipmentSlot slot : EquipmentSlot.values()) {
            if (slot == EquipmentSlot.HAND || slot == EquipmentSlot.OFF_HAND || !mob.canUseEquipmentSlot(slot)) continue;
            if (!mob.getEquipment().getItem(slot).isEmpty()) return true;
        }
        return false;
    }

    private void adopt(JsonObject pet, Mob mob) {
        String id = text(pet, "id"), name = PlainTextComponentSerializer.plainText().serialize(mob.customName());
        String owner = pet.getAsJsonArray("owners").get(0).getAsString();
        if (wearsGear(mob)) {
            refused.put(mob.getUniqueId(), ticks + 15);
            tell(pet, "Take the saddle, armor or chest off " + name + " and they can be your pet.");
            return;
        }
        adopting.add(id);
        JsonObject body = new JsonObject();
        body.addProperty("uuid", owner);
        body.addProperty("species", mob.getType().getKey().getKey());
        body.addProperty("name", name);
        body.addProperty("variant", variantOf(mob));
        body.addProperty("adult", !(mob instanceof Ageable ageable) || ageable.isAdult());
        api("/pets/server/adopt", body, (ok, json) -> {
            adopting.remove(id);
            if (!ok) {
                refused.put(mob.getUniqueId(), ticks + 15);
                tell(pet, text(json, "error"));
                return;
            }
            // The database has the pet now; the animal that walked in is replaced by the managed one.
            if (mob.isValid()) {
                if (mob.isLeashed()) {
                    mob.setLeashHolder(null);
                    mob.getWorld().dropItem(mob.getLocation(), new ItemStack(Material.LEAD));
                }
                for (EquipmentSlot slot : List.of(EquipmentSlot.HAND, EquipmentSlot.OFF_HAND)) {
                    ItemStack held = mob.canUseEquipmentSlot(slot) ? mob.getEquipment().getItem(slot) : null;
                    if (held != null && !held.isEmpty()) mob.getWorld().dropItem(mob.getLocation(), held);
                }
                mob.getWorld().spawnParticle(org.bukkit.Particle.HEART, mob.getLocation().add(0, 1, 0), 10, 0.5, 0.4, 0.5);
                mob.remove();
            }
            tell(pet, text(json, "message") + " See them at fam.xgold.tech/pets");
        });
    }

    private void tell(JsonObject pet, String message) {
        for (JsonElement owner : pet.getAsJsonArray("owners")) {
            Player player = Bukkit.getPlayer(UUID.fromString(owner.getAsString()));
            if (player != null) say(player, message);
        }
    }

    private static <T extends org.bukkit.Keyed> T registered(RegistryKey<T> key, String name) {
        Registry<T> registry = RegistryAccess.registryAccess().getRegistry(key);
        return registry.get(NamespacedKey.minecraft(name));
    }

    /** The colouring that tells one animal of a kind from another, so the pet looks like the one brought in. */
    private static String variantOf(Mob mob) {
        String variant = switch (mob) {
            case Rabbit rabbit -> rabbit.getRabbitType().name();
            case Cat cat -> cat.getCatType().getKey().getKey();
            case Fox fox -> fox.getFoxType().name();
            case Wolf wolf -> wolf.getVariant().getKey().getKey();
            case Parrot parrot -> parrot.getVariant().name();
            case Horse horse -> horse.getColor().name() + ":" + horse.getStyle().name();
            case Llama llama -> llama.getColor().name();
            case Frog frog -> frog.getVariant().getKey().getKey();
            default -> null;
        };
        return variant == null ? null : variant.toLowerCase(Locale.ROOT);
    }

    private void applyVariant(Mob mob, String variant) {
        if (variant.isEmpty()) return;
        String upper = variant.toUpperCase(Locale.ROOT);
        try {
            switch (mob) {
                case Rabbit rabbit -> rabbit.setRabbitType(Rabbit.Type.valueOf(upper));
                case Cat cat -> cat.setCatType(registered(RegistryKey.CAT_VARIANT, variant));
                case Fox fox -> fox.setFoxType(Fox.Type.valueOf(upper));
                case Wolf wolf -> wolf.setVariant(registered(RegistryKey.WOLF_VARIANT, variant));
                case Parrot parrot -> parrot.setVariant(Parrot.Variant.valueOf(upper));
                case Horse horse -> {
                    String[] part = upper.split(":");
                    horse.setColor(Horse.Color.valueOf(part[0]));
                    horse.setStyle(Horse.Style.valueOf(part[1]));
                }
                case Llama llama -> llama.setColor(Llama.Color.valueOf(upper));
                case Frog frog -> frog.setVariant(registered(RegistryKey.FROG_VARIANT, variant));
                default -> { }
            }
        } catch (RuntimeException error) {
            getLogger().warning("Could not give a pet its colouring (" + variant + "): " + error.getMessage());
        }
    }

    // ---- What the website sees ------------------------------------------------------------------

    private Barrel barrelAt(Block block) {
        // The live block entity, so changes to its items and tags are saved together.
        return block != null && block.getType() == Material.BARREL && block.getState(false) instanceof Barrel barrel ? barrel : null;
    }

    private String itemId(ItemStack item) {
        ItemMeta meta = item.getItemMeta();
        String shop = meta == null ? null : meta.getPersistentDataContainer().get(shopKey, PersistentDataType.STRING);
        return shop != null ? "shop:" + shop : item.getType().getKey().getKey();
    }

    private JsonArray contents(Inventory inventory) {
        Map<String, Integer> counts = new LinkedHashMap<>();
        for (ItemStack item : inventory.getStorageContents()) {
            if (item != null && !item.getType().isAir()) counts.merge(itemId(item), item.getAmount(), Integer::sum);
        }
        JsonArray list = new JsonArray();
        counts.forEach((id, count) -> {
            JsonObject entry = new JsonObject();
            entry.addProperty("id", id);
            entry.addProperty("count", count);
            list.add(entry);
        });
        return list;
    }

    private JsonObject room(Block barrel) {
        Map<String, Integer> index = new HashMap<>();
        JsonArray palette = new JsonArray(), cells = new JsonArray();
        for (int dy = FLOOR; dy <= CEILING; dy++) {
            for (int dz = -RADIUS; dz <= RADIUS; dz++) {
                for (int dx = -RADIUS; dx <= RADIUS; dx++) {
                    Block block = barrel.getRelative(dx, dy, dz);
                    Material type = block.getType();
                    if (type.isAir() || type == Material.BARRIER || type == Material.LIGHT || type == Material.STRUCTURE_VOID) {
                        cells.add(0);
                        continue;
                    }
                    String name = type.getKey().getKey();
                    boolean small = block.isPassable() && !block.isLiquid();
                    BoundingBox box = block.getBoundingBox();
                    double height = small ? 0.5 : block.isLiquid() ? 0.9 : Math.max(0.1, Math.min(1, box.getHeight()));
                    height = Math.round(height * 16) / 16.0;
                    Color color = block.getBlockData().getMapColor();
                    String hex = name.contains("glass") && color.asRGB() == 0 ? "#cfe8ff" : String.format("#%06x", color.asRGB());
                    // "minecraft:oak_fence[east=true]" → "east=true": which way it faces and what it joins.
                    String data = block.getBlockData().getAsString();
                    int open = data.indexOf('[');
                    String state = open < 0 ? "" : data.substring(open + 1, data.length() - 1);
                    String key = name + state + height + small;
                    Integer at = index.get(key);
                    if (at == null) {
                        if (palette.size() >= 486) {
                            cells.add(1);
                            continue;
                        }
                        JsonObject entry = new JsonObject();
                        entry.addProperty("n", name);
                        entry.addProperty("c", hex);
                        entry.addProperty("h", height);
                        entry.addProperty("s", small ? 1 : 0);
                        entry.addProperty("b", state);
                        palette.add(entry);
                        at = palette.size();
                        index.put(key, at);
                    }
                    cells.add(at);
                }
            }
        }
        JsonObject room = new JsonObject();
        room.add("palette", palette);
        room.add("cells", cells);
        return room;
    }

    private void sendRoom(JsonObject pet) {
        Block block = home(pet);
        if (block == null) return;
        World world = block.getWorld();
        for (int cx = (block.getX() - RADIUS) >> 4; cx <= (block.getX() + RADIUS) >> 4; cx++) {
            for (int cz = (block.getZ() - RADIUS) >> 4; cz <= (block.getZ() + RADIUS) >> 4; cz++) {
                if (!world.isChunkLoaded(cx, cz)) return;
            }
        }
        Barrel barrel = barrelAt(block);
        if (barrel == null) return;
        String id = text(pet, "id");
        // Keep the barrel's own record of its owners current, for protection while the API is away.
        tag(barrel, pet);
        JsonObject body = new JsonObject();
        body.addProperty("pet", id);
        body.add("room", room(block));
        body.add("barrel", contents(barrel.getInventory()));
        String sent = body.toString();
        if (sent.equals(sentRooms.get(id))) return;
        sentRooms.put(id, sent);
        api("/pets/server/room", body, (ok, json) -> {
            if (!ok) sentRooms.remove(id);
        });
    }

    private void tag(Barrel barrel, JsonObject pet) {
        List<String> owners = new ArrayList<>();
        pet.getAsJsonArray("owners").forEach(owner -> owners.add(owner.getAsString()));
        PersistentDataContainer data = barrel.getPersistentDataContainer();
        data.set(petKey, PersistentDataType.STRING, text(pet, "id"));
        data.set(ownersKey, PersistentDataType.STRING, String.join(",", owners));
    }

    // ---- Barrel actions asked for on the website ------------------------------------------------

    private void run(JsonObject command) {
        String id = text(command, "id");
        JsonObject pet = pets.get(text(command, "pet"));
        if (pet == null || !running.add(id)) return;
        Block block = home(pet);
        if (block == null) {
            report(id, false, "Place your !pet barrel first.", null);
            return;
        }
        block.getWorld().getChunkAtAsync(block.getX() >> 4, block.getZ() >> 4).thenAccept(chunk -> {
            try {
                carryOut(id, command, pet, block);
            } catch (RuntimeException error) {
                getLogger().warning("Command " + id + " failed: " + error);
                running.remove(id);
            }
        });
    }

    private void carryOut(String id, JsonObject command, JsonObject pet, Block block) {
        Barrel barrel = barrelAt(block);
        if (barrel == null) {
            report(id, false, "The pet barrel is gone. Place a new !pet barrel.", null);
            return;
        }
        Inventory inventory = barrel.getInventory();
        String done = barrel.getPersistentDataContainer().getOrDefault(doneKey, PersistentDataType.STRING, "");
        for (String line : done.split("\n")) {
            String[] part = line.split("\\|", 3);
            if (part.length == 3 && part[0].equals(id)) {
                // Already carried out; only the report was lost.
                report(id, part[1].equals("1"), part[2], contents(inventory));
                return;
            }
        }
        if (!inventory.getViewers().isEmpty()) {
            running.remove(id); // someone has it open: try again on a later poll
            return;
        }
        String type = text(command, "type"), problem = null;
        JsonObject args = command.getAsJsonObject("args");
        switch (type) {
            case "feed" -> {
                String food = text(args, "food");
                if (!takeOne(inventory, food)) problem = "There is none of that left in the barrel.";
            }
            case "deliver" -> {
                ItemStack item = shopItem(text(args, "item"), text(args, "material"), text(args, "label"));
                // Bought food is ordinary food, so it stacks with what you farm.
                if (item != null && args.has("plain") && args.get("plain").getAsBoolean()) item = new ItemStack(item.getType());
                if (item == null || !inventory.addItem(item).isEmpty()) problem = "The barrel is full.";
            }
            case "trade" -> {
                int wanted = args.get("diamonds").getAsInt(), held = 0;
                for (ItemStack item : inventory.getStorageContents()) {
                    if (item != null && itemId(item).equals("diamond")) held += item.getAmount();
                }
                if (held < wanted) problem = "Not enough diamonds in the barrel.";
                else for (int i = 0; i < wanted; i++) takeOne(inventory, "diamond");
            }
            case "place" -> {
                String item = "shop:" + text(args, "item");
                if (!holds(inventory, item)) problem = "It is not in the barrel any more.";
                else if (!place(block, args.get("dx").getAsInt(), args.get("dz").getAsInt(), Material.matchMaterial(text(args, "material"))))
                    problem = "There is no room for it there.";
                else takeOne(inventory, item);
            }
            default -> problem = "This server does not know that action yet.";
        }
        List<String> lines = new ArrayList<>(Arrays.asList(done.split("\n")));
        lines.removeIf(String::isBlank);
        lines.add(id + "|" + (problem == null ? "1" : "0") + "|" + (problem == null ? "" : problem));
        while (lines.size() > 20) lines.remove(0);
        barrel.getPersistentDataContainer().set(doneKey, PersistentDataType.STRING, String.join("\n", lines));
        // Diamonds become coins in the database, so write the world now rather than risk a rollback handing them back.
        if (type.equals("trade") && problem == null) block.getWorld().save();
        report(id, problem == null, problem == null ? "" : problem, contents(inventory));
    }

    private boolean holds(Inventory inventory, String id) {
        for (ItemStack item : inventory.getStorageContents()) {
            if (item != null && !item.getType().isAir() && itemId(item).equals(id)) return true;
        }
        return false;
    }

    /** The first empty block with something under it, in one column of the pet's own space. */
    private static Block floorSpot(Block barrel, int dx, int dz) {
        if (Math.abs(dx) > RADIUS || Math.abs(dz) > RADIUS) return null;
        for (int dy = FLOOR + 1; dy <= FLOOR + 3; dy++) {
            Block spot = barrel.getRelative(dx, dy, dz);
            if (spot.getType().isAir() && spot.getRelative(BlockFace.DOWN).getType().isSolid()) return spot;
        }
        return null;
    }

    /** Puts a bought piece into the room. Only ever into air. A bed also needs the block behind. */
    private boolean place(Block barrel, int dx, int dz, Material material) {
        Block spot = floorSpot(barrel, dx, dz);
        if (spot == null || material == null) return false;
        if (!(material.createBlockData() instanceof Bed)) {
            spot.setType(material);
            return true;
        }
        Block head = spot.getRelative(BlockFace.SOUTH);
        if (dz >= RADIUS || !head.getType().isAir() || !head.getRelative(BlockFace.DOWN).getType().isSolid()) return false;
        for (Bed.Part part : Bed.Part.values()) {
            Bed data = (Bed) material.createBlockData();
            data.setPart(part);
            data.setFacing(BlockFace.SOUTH);
            (part == Bed.Part.HEAD ? head : spot).setBlockData(data, false);
        }
        return true;
    }

    private boolean takeOne(Inventory inventory, String id) {
        ItemStack[] items = inventory.getStorageContents();
        for (int slot = 0; slot < items.length; slot++) {
            ItemStack item = items[slot];
            if (item == null || item.getType().isAir() || !itemId(item).equals(id)) continue;
            item.setAmount(item.getAmount() - 1);
            inventory.setItem(slot, item.getAmount() > 0 ? item : null);
            return true;
        }
        return false;
    }

    private ItemStack shopItem(String id, String material, String label) {
        Material type = Material.matchMaterial(material);
        if (type == null) return null;
        ItemStack item = new ItemStack(type);
        ItemMeta meta = item.getItemMeta();
        meta.displayName(Component.text(label, NamedTextColor.AQUA));
        meta.getPersistentDataContainer().set(shopKey, PersistentDataType.STRING, id);
        item.setItemMeta(meta);
        return item;
    }

    private void report(String id, boolean ok, String message, JsonArray barrel) {
        JsonObject body = new JsonObject();
        body.addProperty("id", id);
        body.addProperty("ok", ok);
        body.addProperty("message", message);
        if (barrel != null) body.add("barrel", barrel);
        api("/pets/server/result", body, (sent, json) -> running.remove(id));
    }

    // ---- Care in the game -------------------------------------------------------------------------

    @EventHandler(priority = EventPriority.HIGH)
    public void onUse(PlayerInteractEntityEvent event) {
        String id = petId(event.getRightClicked());
        if (id == null) return;
        event.setCancelled(true);
        if (event.getHand() != EquipmentSlot.HAND) return;
        Player player = event.getPlayer();
        JsonObject pet = pets.get(id);
        if (pet == null) return;
        String name = text(pet, "name");
        if (!owns(pet, player.getUniqueId())) {
            if (player.getInventory().getItemInMainHand().getType().isAir() && !away(pet)) meet(player, id, "stroke");
            else say(player, name + " belongs to someone else.");
            return;
        }
        ItemStack held = player.getInventory().getItemInMainHand();
        String item = held.getType().isAir() ? "" : itemId(held);
        if (away(pet)) {
            if (item.equals(text(pet, "favorite"))) give(player, id, "/pets/server/return", null, item, true);
            else say(player, name + " will only come home for " + words(text(pet, "favorite")) + ".");
            return;
        }
        boolean food = item.equals("shop:treat");
        for (JsonElement choice : pet.getAsJsonArray("foods")) food |= choice.getAsString().equals(item);
        if (food) give(player, id, "/pets/server/care", "feed", item, true);
        else if (held.getType() == Material.WATER_BUCKET) give(player, id, "/pets/server/care", "water", item, false);
        else if (held.getType() == Material.BRUSH) give(player, id, "/pets/server/care", "bathe", item, false);
        else if (item.equals("shop:ball") || item.equals("shop:rope")) give(player, id, "/pets/server/care", "play", item, false);
        else {
            describe(player, pet);
            if (item.isEmpty()) give(player, id, "/pets/server/care", "pet", item, false); // an empty hand strokes it
        }
    }

    /** Takes the food first and hands it back if the API says no, so it can't be given twice. */
    private void give(Player player, String petId, String path, String action, String item, boolean consume) {
        if (!caring.add(petId)) return;
        ItemStack one = null;
        if (consume) {
            ItemStack held = player.getInventory().getItemInMainHand();
            one = held.asOne();
            held.setAmount(held.getAmount() - 1);
        }
        ItemStack taken = one;
        Location where = player.getLocation();
        JsonObject body = new JsonObject();
        body.addProperty("uuid", player.getUniqueId().toString());
        body.addProperty("food", item);
        if (action != null) body.addProperty("action", action);
        body.addProperty("requestId", UUID.randomUUID().toString());
        once(path, body, (ok, json) -> {
            caring.remove(petId);
            if (ok) {
                int coins = json.has("coins") ? json.get("coins").getAsInt() : 0;
                say(player, text(json, "message") + (coins > 0 ? " +" + coins + " coins" : ""));
                Mob mob = mobs.get(petId);
                if (mob != null) mob.getWorld().spawnParticle(org.bukkit.Particle.HEART, mob.getLocation().add(0, 1, 0), 6, 0.4, 0.3, 0.4);
                return;
            }
            say(player, text(json, "error"));
            if (taken == null) return;
            if (player.isOnline()) player.getInventory().addItem(taken).values().forEach(left -> player.getWorld().dropItem(player.getLocation(), left));
            else where.getWorld().dropItem(where, taken);
        });
    }

    private void describe(Player player, JsonObject pet) {
        JsonObject stats = pet.getAsJsonObject("stats");
        say(player, text(pet, "name") + " · Food " + stats.get("hunger").getAsInt() + " · Clean " + stats.get("hygiene").getAsInt()
                + " · Happy " + stats.get("happiness").getAsInt() + " · Energy " + stats.get("energy").getAsInt());
        if (pet.has("nature") && !pet.get("nature").isJsonNull()) {
            JsonObject nature = pet.getAsJsonObject("nature"), doing = doing(pet);
            say(player, words(text(nature, "primary")) + ", with a " + text(nature, "secondary") + " streak · Bond " + pet.get("friendship").getAsInt()
                    + (doing == null ? "" : " · " + text(pet, "name") + " " + text(doing, "line")));
        }
        say(player, "Favorite food: " + words(text(pet, "favorite")) + ". Brush to bathe, water bucket for a drink. Say a trick’s name to practice it.");
    }

    @EventHandler(ignoreCancelled = true)
    public void onDamage(EntityDamageEvent event) {
        String id = petId(event.getEntity());
        if (id != null && event instanceof EntityDamageByEntityEvent hit && hit.getDamager() instanceof Player player) meet(player, id, "hit");
        protect(event.getEntity(), event);
    }

    @EventHandler(ignoreCancelled = true)
    public void onLeash(PlayerLeashEntityEvent event) { protect(event.getEntity(), event); }

    @EventHandler(ignoreCancelled = true)
    public void onLove(EntityEnterLoveModeEvent event) { protect(event.getEntity(), event); }

    @EventHandler(ignoreCancelled = true)
    public void onTame(EntityTameEvent event) { protect(event.getEntity(), event); }

    @EventHandler(ignoreCancelled = true)
    public void onTarget(EntityTargetEvent event) {
        protect(event.getEntity(), event);
        if (event.getTarget() != null) protect(event.getTarget(), event);
    }

    @EventHandler(ignoreCancelled = true)
    public void onPortal(EntityPortalEvent event) { protect(event.getEntity(), event); }

    @EventHandler(ignoreCancelled = true)
    public void onTransform(EntityTransformEvent event) { protect(event.getEntity(), event); }

    @EventHandler(ignoreCancelled = true)
    public void onVehicle(VehicleEnterEvent event) { protect(event.getEntered(), event); }

    @EventHandler(ignoreCancelled = true)
    public void onBucket(PlayerBucketEntityEvent event) { protect(event.getEntity(), event); }

    private void protect(Entity entity, Cancellable event) {
        if (petId(entity) != null) event.setCancelled(true);
    }

    private String petId(Entity entity) {
        return entity.getPersistentDataContainer().get(petKey, PersistentDataType.STRING);
    }

    // ---- The pet barrel -------------------------------------------------------------------------

    /** The owners written on a pet barrel, or null for any other block. */
    private List<String> barrelOwners(Block block) {
        Barrel barrel = barrelAt(block);
        if (barrel == null) return null;
        String owners = barrel.getPersistentDataContainer().get(ownersKey, PersistentDataType.STRING);
        return owners == null ? null : Arrays.asList(owners.split(","));
    }

    @EventHandler(ignoreCancelled = false)
    public void onOpen(PlayerInteractEvent event) {
        if (event.getAction() != Action.RIGHT_CLICK_BLOCK || event.getClickedBlock() == null) return;
        List<String> owners = barrelOwners(event.getClickedBlock());
        if (owners == null) return;
        Player player = event.getPlayer();
        if (!owners.contains(player.getUniqueId().toString())) {
            event.setCancelled(true);
            say(player, "That is someone's pet barrel.");
            return;
        }
        // Opening your own barrel while the pet is missing says where to look.
        JsonObject pet = pets.values().stream().filter(p -> owns(p, player.getUniqueId())).findFirst().orElse(null);
        if (pet != null && away(pet)) {
            JsonObject spot = pet.getAsJsonObject("away");
            say(player, text(pet, "name") + " ran away! Look around x " + near(spot, "x") + ", z " + near(spot, "z")
                    + " and offer " + words(text(pet, "favorite")) + ".");
        }
    }

    @EventHandler(ignoreCancelled = true)
    public void onBreak(BlockBreakEvent event) {
        List<String> owners = barrelOwners(event.getBlock());
        if (owners == null) return;
        Player player = event.getPlayer();
        String id = barrelAt(event.getBlock()).getPersistentDataContainer().get(petKey, PersistentDataType.STRING);
        JsonObject pet = pets.get(id);
        if (!owners.contains(player.getUniqueId().toString())) {
            event.setCancelled(true);
            say(player, "That is someone's pet barrel.");
        } else if (pet != null && away(pet)) {
            event.setCancelled(true);
            say(player, "Bring " + text(pet, "name") + " home before moving the barrel.");
        } else if (pet != null && event.getBlock().equals(home(pet))) {
            unclaim(player.getUniqueId(), player, event.getBlock());
        }
    }

    @EventHandler
    public void onExplode(EntityExplodeEvent event) { event.blockList().removeIf(block -> barrelOwners(block) != null); }

    @EventHandler
    public void onBlockExplode(BlockExplodeEvent event) { event.blockList().removeIf(block -> barrelOwners(block) != null); }

    @EventHandler(ignoreCancelled = true)
    public void onBurn(BlockBurnEvent event) {
        if (barrelOwners(event.getBlock()) != null) event.setCancelled(true);
    }

    @EventHandler(ignoreCancelled = true)
    public void onHopper(InventoryMoveItemEvent event) {
        if (isPetBarrel(event.getSource()) || isPetBarrel(event.getDestination())) event.setCancelled(true);
    }

    private boolean isPetBarrel(Inventory inventory) {
        InventoryHolder holder = inventory.getHolder(false);
        return holder instanceof Barrel barrel && barrel.getPersistentDataContainer().has(ownersKey, PersistentDataType.STRING);
    }

    @EventHandler
    public void onClose(InventoryCloseEvent event) {
        if (!isPetBarrel(event.getInventory())) return;
        Barrel barrel = (Barrel) event.getInventory().getHolder(false);
        JsonObject pet = pets.get(barrel.getPersistentDataContainer().get(petKey, PersistentDataType.STRING));
        if (pet != null) getServer().getScheduler().runTask(this, () -> sendRoom(pet));
    }

    // ---- Placing a !pet barrel ------------------------------------------------------------------

    @EventHandler(priority = EventPriority.MONITOR, ignoreCancelled = true)
    public void onPlace(BlockPlaceEvent event) {
        ItemMeta meta = event.getItemInHand().getItemMeta();
        if (event.getBlockPlaced().getType() != Material.BARREL || meta == null || !meta.hasDisplayName()) return;
        if (!PlainTextComponentSerializer.plainText().serialize(meta.displayName()).trim().equalsIgnoreCase(BARREL_NAME)) return;
        claim(event.getPlayer(), event.getBlockPlaced());
    }

    private static int near(JsonObject spot, String axis) {
        return Math.round(spot.get(axis).getAsInt() / 25f) * 25;
    }

    private void claim(Player player, Block block) {
        UUID uuid = player.getUniqueId();
        JsonObject body = new JsonObject();
        body.addProperty("uuid", uuid.toString());
        body.addProperty("world", block.getWorld().getName());
        body.addProperty("x", block.getX());
        body.addProperty("y", block.getY());
        body.addProperty("z", block.getZ());
        Block old = pets.values().stream().filter(p -> owns(p, uuid)).findFirst().map(this::home).orElse(null);
        api("/pets/server/claim", body, (ok, json) -> {
            if (!ok) {
                say(player, text(json, "error"));
                return;
            }
            if (old != null && !old.equals(block)) untag(old);
            Barrel barrel = barrelAt(block);
            if (barrel != null) {
                barrel.getPersistentDataContainer().set(petKey, PersistentDataType.STRING, text(json, "pet"));
                barrel.getPersistentDataContainer().set(ownersKey, PersistentDataType.STRING, uuid.toString());
            }
            sentRooms.remove(text(json, "pet"));
            String name = text(json, "name");
            say(player, "Pet space ready: a 9×9 floor one block above the barrel, five blocks high. "
                    + (name.isEmpty() ? "Now bring in a name-tagged animal." : name + " is moving in."));
        });
    }

    private void unclaim(UUID player, Player sender, Block block) {
        JsonObject body = new JsonObject();
        body.addProperty("uuid", player.toString());
        api("/pets/server/unclaim", body, (ok, json) -> {
            if (ok) untag(block);
            say(sender, ok ? "Pet space removed. Place your !pet barrel again to make a new one." : text(json, "error"));
        });
    }

    private void untag(Block block) {
        block.getWorld().getChunkAtAsync(block.getX() >> 4, block.getZ() >> 4).thenAccept(chunk -> {
            Barrel barrel = barrelAt(block);
            if (barrel == null) return;
            barrel.getPersistentDataContainer().remove(petKey);
            barrel.getPersistentDataContainer().remove(ownersKey);
        });
    }

    // ---- Small things -----------------------------------------------------------------------------

    private static boolean owns(JsonObject pet, UUID player) {
        for (JsonElement owner : pet.getAsJsonArray("owners")) {
            if (owner.getAsString().equalsIgnoreCase(player.toString())) return true;
        }
        return false;
    }

    private static String text(JsonObject object, String key) {
        JsonElement value = object.get(key);
        return value == null || value.isJsonNull() ? "" : value.getAsString();
    }

    private static String words(String id) {
        return id.replace('_', ' ');
    }

    private static void say(Player sender, String message) {
        sender.sendMessage(Component.text("[Pets] ", NamedTextColor.GOLD).append(Component.text(message, NamedTextColor.WHITE)));
    }
}
