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
import org.bukkit.World;
import org.bukkit.attribute.Attribute;
import org.bukkit.block.Barrel;
import org.bukkit.block.Block;
import org.bukkit.command.Command;
import org.bukkit.command.CommandSender;
import org.bukkit.command.ConsoleCommandSender;
import org.bukkit.entity.Ageable;
import org.bukkit.entity.Breedable;
import org.bukkit.entity.Entity;
import org.bukkit.entity.EntityType;
import org.bukkit.entity.Mob;
import org.bukkit.entity.Player;
import org.bukkit.event.Cancellable;
import org.bukkit.event.EventHandler;
import org.bukkit.event.EventPriority;
import org.bukkit.event.Listener;
import org.bukkit.event.block.Action;
import org.bukkit.event.block.BlockBreakEvent;
import org.bukkit.event.block.BlockBurnEvent;
import org.bukkit.event.block.BlockExplodeEvent;
import org.bukkit.event.entity.EntityDamageEvent;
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
import org.bukkit.persistence.PersistentDataContainer;
import org.bukkit.persistence.PersistentDataType;
import org.bukkit.plugin.java.JavaPlugin;
import org.bukkit.util.BoundingBox;

import java.net.URI;
import java.net.http.HttpClient;
import java.net.http.HttpRequest;
import java.net.http.HttpResponse;
import java.time.Duration;
import java.util.ArrayList;
import java.util.Arrays;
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
 * The Minecraft half of Family Pets. The family API is the record and owns the rules; this plugin
 * shows each pet as a mob in its room, reports the room and barrel, carries out barrel actions the
 * website asked for, and passes in-game care to the API.
 *
 * Pet mobs are never saved to disk: they are spawned when their room is loaded, so there can be no
 * duplicates or leftovers.
 */
public final class FamilyPets extends JavaPlugin implements Listener {
    private static final int RADIUS = 4, HEIGHT = 7;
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
    private final Map<String, String> sentRooms = new HashMap<>();
    private final Set<String> running = new HashSet<>();
    private final Set<String> caring = new HashSet<>();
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
    }

    @Override
    public void onDisable() {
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
            if (json == null) answer.addProperty("error", "Family Pets is not answering. Try again shortly.");
            if (isEnabled()) getServer().getScheduler().runTask(this, () -> then.accept(ok, answer));
        });
    }

    private void tick() {
        ticks++;
        if (!polling) {
            polling = true;
            api("/pets/server/state", null, (ok, json) -> {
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
        for (JsonElement element : state.getAsJsonArray("commands")) run(element.getAsJsonObject());
    }

    // ---- The pet itself ------------------------------------------------------------------------

    private void removeMob(String id) {
        Mob mob = mobs.remove(id);
        if (mob != null) mob.remove();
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
        if (home == null) {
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
                || Math.abs(at.getZ() - home.getZ() - 0.5) > RADIUS + 0.6 || at.getY() < home.getY() - 2 || at.getY() > home.getY() + HEIGHT)) {
            mob.teleport(roomSpot(home));
        }
    }

    private static boolean canStand(Block feet) {
        return feet.getRelative(0, -1, 0).getType().isSolid() && feet.isPassable() && !feet.isLiquid()
                && feet.getRelative(0, 1, 0).isPassable() && !feet.getRelative(0, 1, 0).isLiquid();
    }

    /** A random standable place inside the room, or on top of the barrel when there is none. */
    private Location roomSpot(Block barrel) {
        List<Block> spots = new ArrayList<>();
        for (int dx = -RADIUS; dx <= RADIUS; dx++) {
            for (int dz = -RADIUS; dz <= RADIUS; dz++) {
                for (int dy = 0; dy <= 2; dy++) {
                    Block feet = barrel.getRelative(dx, dy, dz);
                    if (canStand(feet)) {
                        spots.add(feet);
                        break;
                    }
                }
            }
        }
        Block spot = spots.isEmpty() ? barrel.getRelative(0, 1, 0) : spots.get(ThreadLocalRandom.current().nextInt(spots.size()));
        return spot.getLocation().add(0.5, 0, 0.5);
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
        if (pet == null || away(pet) || !mob.isValid() || ThreadLocalRandom.current().nextBoolean()) return;
        Block home = home(pet);
        if (home != null) mob.getPathfinder().moveTo(roomSpot(home), 1.0);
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
        for (int dy = -1; dy < HEIGHT - 1; dy++) {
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
                    String key = name + height + small;
                    Integer at = index.get(key);
                    if (at == null) {
                        if (palette.size() >= 128) {
                            cells.add(1);
                            continue;
                        }
                        JsonObject entry = new JsonObject();
                        entry.addProperty("n", name);
                        entry.addProperty("c", hex);
                        entry.addProperty("h", height);
                        entry.addProperty("s", small ? 1 : 0);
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
            report(id, false, "Claim a barrel first.", null);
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
            report(id, false, "The pet barrel is gone. Claim a new one.", null);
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
            say(player, name + " belongs to someone else.");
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
        else if (held.getType() == Material.BRUSH) give(player, id, "/pets/server/care", "bathe", item, false);
        else if (item.equals("shop:ball") || item.equals("shop:rope")) give(player, id, "/pets/server/care", "play", item, false);
        else describe(player, pet);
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
        api(path, body, (ok, json) -> {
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
        say(player, "Eats " + words(text(pet, "favorite")) + " (favorite). Brush to bathe. More at fam.xgold.tech/pets");
    }

    @EventHandler(ignoreCancelled = true)
    public void onDamage(EntityDamageEvent event) { protect(event.getEntity(), event); }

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
        if (owners == null || owners.contains(event.getPlayer().getUniqueId().toString())) return;
        event.setCancelled(true);
        say(event.getPlayer(), "That is someone's pet barrel.");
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

    // ---- /pet ------------------------------------------------------------------------------------

    @Override
    public boolean onCommand(CommandSender sender, Command command, String label, String[] args) {
        String action = args.length == 0 ? "stats" : args[0].toLowerCase(Locale.ROOT);
        // The console form names the barrel and the player, for setup and testing without a client.
        if (action.equals("claim") && sender instanceof ConsoleCommandSender && args.length == 6) {
            World world = Bukkit.getWorld(args[1]);
            if (world == null) return false;
            claim(sender, UUID.fromString(args[5]), world.getBlockAt(Integer.parseInt(args[2]), Integer.parseInt(args[3]), Integer.parseInt(args[4])));
            return true;
        }
        if (!(sender instanceof Player player)) {
            sender.sendMessage("pet claim <world> <x> <y> <z> <player uuid>");
            return true;
        }
        JsonObject pet = pets.values().stream().filter(p -> owns(p, player.getUniqueId())).findFirst().orElse(null);
        switch (action) {
            case "claim" -> {
                Block block = player.getTargetBlockExact(5);
                if (block == null || block.getType() != Material.BARREL) say(player, "Look at a barrel, then type /pet claim.");
                else claim(player, player.getUniqueId(), block);
            }
            case "unclaim" -> {
                Block home = pet == null ? null : home(pet);
                if (home == null) say(player, "You have no pet room to give up.");
                else unclaim(player.getUniqueId(), player, home);
            }
            case "stats" -> {
                if (pet == null) say(player, "Adopt a pet at fam.xgold.tech/pets first.");
                else if (away(pet)) {
                    JsonObject spot = pet.getAsJsonObject("away");
                    say(player, text(pet, "name") + " ran away! Look around x " + near(spot, "x") + ", z " + near(spot, "z")
                            + " and offer " + words(text(pet, "favorite")) + ".");
                } else {
                    describe(player, pet);
                    if (home(pet) == null) say(player, "No room yet: look at a barrel and type /pet claim.");
                }
            }
            default -> say(player, "/pet claim · /pet stats · /pet unclaim");
        }
        return true;
    }

    private static int near(JsonObject spot, String axis) {
        return Math.round(spot.get(axis).getAsInt() / 25f) * 25;
    }

    private void claim(CommandSender sender, UUID player, Block block) {
        List<String> owners = barrelOwners(block);
        if (block.getType() != Material.BARREL || owners != null && !owners.contains(player.toString())) {
            say(sender, block.getType() == Material.BARREL ? "That is someone else's pet barrel." : "That is not a barrel.");
            return;
        }
        JsonObject body = new JsonObject();
        body.addProperty("uuid", player.toString());
        body.addProperty("world", block.getWorld().getName());
        body.addProperty("x", block.getX());
        body.addProperty("y", block.getY());
        body.addProperty("z", block.getZ());
        Block old = pets.values().stream().filter(p -> owns(p, player)).findFirst().map(this::home).orElse(null);
        api("/pets/server/claim", body, (ok, json) -> {
            if (!ok) {
                say(sender, text(json, "error"));
                return;
            }
            if (old != null && !old.equals(block)) untag(old);
            Barrel barrel = barrelAt(block);
            if (barrel != null) {
                barrel.getPersistentDataContainer().set(petKey, PersistentDataType.STRING, text(json, "pet"));
                barrel.getPersistentDataContainer().set(ownersKey, PersistentDataType.STRING, player.toString());
            }
            sentRooms.remove(text(json, "pet"));
            say(sender, "This is " + text(json, "name") + "'s room now: 9×9 around the barrel.");
        });
    }

    private void unclaim(UUID player, CommandSender sender, Block block) {
        JsonObject body = new JsonObject();
        body.addProperty("uuid", player.toString());
        api("/pets/server/unclaim", body, (ok, json) -> {
            if (ok) untag(block);
            say(sender, ok ? text(json, "name") + "'s room is given up. Claim a barrel to make a new one." : text(json, "error"));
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

    private static void say(CommandSender sender, String message) {
        sender.sendMessage(Component.text("[Pets] ", NamedTextColor.GOLD).append(Component.text(message, NamedTextColor.WHITE)));
    }
}
