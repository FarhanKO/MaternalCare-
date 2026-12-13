package plus.maternalcare.guardian;
public class GuardianSosWidget extends GuardianWidget {
    @Override int layout() { return R.layout.widget_guardian_sos; }
    @Override boolean emergency() { return true; }
}
